import { useEffect, useMemo, useRef, useState } from 'react'
import { createPlaybackSync, playbackDestination } from '@/features/playback/playbackSync'
import { PLAYER_KIND } from '@/services/video/sources'
import { SOCKET_STATUS } from '@/services/websocket/roomSocket'
import { useAuthStore } from '@/stores/authStore'
import { serverNow, useRoomStore } from '@/stores/roomStore'

const REFUSAL_SHOWN_MS = 6_000

/**
 * Keeps a player in step with the room, and turns the viewer's play, pause and seek into
 * commands for the whole room. The logic is in playbackSync.js; this connects it to the room's
 * connection, its clock and the player.
 *
 * @param playback    the room's playback state (room.playback)
 * @param canControl  whether this viewer may control playback in this room
 * @param kind        the player's PLAYER_KIND
 * @param state       the player's state, from useVideoPlayer
 * @param controls    the player's controls, from useVideoPlayer
 * @param destination  where commands go (default: the video room's /app/rooms/{code}/playback)
 * @param commandFields added to every command, for example the song it is about (music rooms)
 * @param canNudgeRate  whether the player's speed can be adjusted finely (default: all but YouTube)
 *
 * Returns:
 *   actions   { play, pause, seek, resume }: what the app's controls call instead of the player's own
 *   canAct    whether those do anything right now (allowed to control, and connected)
 *   blocked   true while the browser refuses to start playback until the viewer clicks
 *   resume()  call from that click
 *   refusal   null, or the backend's reason for refusing the viewer's last action
 *
 * The component that uses this must be keyed by the video, like useVideoPlayer.
 */
export function useSyncedPlayback({
  code,
  playback,
  canControl,
  kind,
  state,
  controls,
  destination: customDestination,
  commandFields,
  canNudgeRate: customCanNudgeRate,
}) {
  const destination = customDestination ?? playbackDestination(code)
  const canNudgeRate = customCanNudgeRate ?? kind !== PLAYER_KIND.youtube
  const userId = useAuthStore((auth) => auth.user?.id)
  const socket = useRoomStore((room) => room.socket)
  const connected = useRoomStore((room) => room.connection === SOCKET_STATUS.connected)
  // Only whether it is known: later, finer measurements are picked up by the routine check
  const clockKnown = useRoomStore((room) => room.clockOffset !== null)
  const [blocked, setBlocked] = useState(false)
  const [refusal, setRefusal] = useState(null)
  const sync = useRef(null)
  // Fixed for as long as the component shows this recording, like everything the engine is made with
  const extraFields = useRef(commandFields)

  // Everything this depends on stays the same for as long as the component shows this video
  useEffect(() => {
    const engine = createPlaybackSync({
      player: controls,
      userId,
      canNudgeRate,
      getServerNow: serverNow,
      sendCommand: (command) =>
        useRoomStore.getState().socket?.send(destination, { ...extraFields.current, ...command }) ??
        false,
      onBlockedChange: setBlocked,
    })
    sync.current = engine
    return () => {
      sync.current = null
      engine.destroy()
    }
  }, [destination, controls, canNudgeRate, userId])

  // These run after the effect above, in this order, also on the first render
  useEffect(() => {
    sync.current?.setCanControl(canControl)
  }, [canControl])

  useEffect(() => {
    sync.current?.setPlayerState(state)
  }, [state])

  useEffect(() => {
    if (playback) {
      sync.current?.setRoomState(playback)
    }
  }, [playback])

  useEffect(() => {
    sync.current?.refresh()
  }, [clockKnown, connected])

  // The backend's answer to a command it refused, for example from a viewer who lost the right
  // to control playback a moment ago
  useEffect(() => {
    if (!socket) {
      return undefined
    }
    let timer = null
    const stopListening = socket.onRefused(destination, (message) => {
      sync.current?.rejected()
      setRefusal(message || 'That did not work. Try again.')
      clearTimeout(timer)
      timer = setTimeout(() => setRefusal(null), REFUSAL_SHOWN_MS)
    })
    return () => {
      clearTimeout(timer)
      stopListening()
    }
  }, [socket, destination])

  const actions = useMemo(
    () => ({
      play: () => sync.current?.play(),
      pause: () => sync.current?.pause(),
      seek: (seconds) => sync.current?.seek(seconds),
      resume: () => sync.current?.resume(),
    }),
    [],
  )

  return {
    actions,
    canAct: canControl && connected,
    blocked,
    resume: () => sync.current?.resume(),
    refusal,
  }
}
