import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { musicTopic } from '@/features/music/musicCache'
import { indexOfTrack, musicOf } from '@/features/music/musicState'
import {
  MUSIC_EVENT,
  musicEndedDestination,
  musicPlaybackDestination,
  musicTrackDestination,
} from '@/features/music/musicSync'
import { ROOM_EVENT, roomTopic } from '@/features/rooms/roomEvents'
import { roomKeys } from '@/features/rooms/roomKeys'
import { SOCKET_STATUS } from '@/services/websocket/roomSocket'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'
import { useRoomStore } from '@/stores/roomStore'

/** "Previous" restarts the song once it has played this long, as music players do. */
export const RESTART_AFTER_S = 3

/** How long the reason for a refused action stays on screen. */
const REFUSAL_SHOWN_MS = 6_000

/**
 * What the music room's controls do, in one place: the room's current song, and play, pause,
 * seek, previous, next and choosing a song from the queue.
 *
 * Everything acts for the whole room. Play, pause and seek go through the current song's player
 * (see MusicPlayerHost); a change of song is a command to the server, and every listener's player
 * moves to the new song when the room does. Nothing changes here before the server says so.
 *
 * Returns { music, queue, track, index, hasPrevious, hasNext, actions, refusal }.
 * `music`: the room's music state (an empty one before the first song).
 * `refusal`: the server's reason for refusing this listener's last action, for a few seconds.
 *
 * It also follows who in the room is waiting for their player to load (useMusicPlayerStore's
 * `buffering`), forgotten whenever the connection drops: the reports start again from scratch.
 */
export function useMusicController(room) {
  const queryClient = useQueryClient()
  const socket = useRoomStore((live) => live.socket)
  const connected = useRoomStore((live) => live.connection === SOCKET_STATUS.connected)
  const music = musicOf(room)
  const { code } = room
  const index = indexOfTrack(music, music.currentTrackId)
  const track = index >= 0 ? music.queue[index] : null
  const { queue } = music
  const [refusal, setRefusal] = useState(null)

  // Refusals of whatever this listener sent: a change of song, or play, pause or seek
  useEffect(() => {
    if (!socket) {
      return undefined
    }
    let timer = null
    const show = (message) => {
      setRefusal(message || 'That did not work. Try again.')
      clearTimeout(timer)
      timer = setTimeout(() => setRefusal(null), REFUSAL_SHOWN_MS)
    }
    const stops = [musicTrackDestination, musicPlaybackDestination, musicEndedDestination].map(
      (destination) => socket.onRefused(destination(code), show),
    )
    return () => {
      clearTimeout(timer)
      stops.forEach((stop) => stop())
    }
  }, [socket, code])

  useEffect(() => {
    if (!socket) {
      return undefined
    }
    const store = useMusicPlayerStore.getState
    const stops = [
      socket.subscribe(musicTopic(code), (event) => {
        if (event?.type === MUSIC_EVENT.buffering && event.actorId) {
          store().setBuffering(event.actorId, Boolean(event.buffering))
        }
      }),
      // Someone who left, lost their connection or came back (a reload, a closed tab) is not
      // waiting for that player any more: it never got to say so itself
      socket.subscribe(roomTopic(code), (event) => {
        if (
          event?.participantId &&
          [
            ROOM_EVENT.participantLeft,
            ROOM_EVENT.participantOffline,
            ROOM_EVENT.participantOnline,
          ].includes(event.type)
        ) {
          store().setBuffering(event.participantId, false)
        }
      }),
    ]
    return () => stops.forEach((stop) => stop())
  }, [socket, code])

  // Reports start again from scratch when the connection drops, and with every new song
  const currentTrackId = music.currentTrackId
  useEffect(() => {
    if (!connected || currentTrackId) {
      useMusicPlayerStore.getState().clearBuffering()
    }
  }, [connected, currentTrackId])

  const actions = useMemo(() => {
    const controls = () => useMusicPlayerStore.getState().controls
    // Made from the newest state this listener has, read at the moment of the click
    const changeTrack = (trackId, playing) =>
      useRoomStore.getState().socket?.send(musicTrackDestination(code), {
        trackId,
        playing,
        version: queryClient.getQueryData(roomKeys.all(code))?.music?.playbackVersion,
      }) ?? false
    return {
      play: () => controls()?.play(),
      pause: () => controls()?.pause(),
      seek: (seconds) => controls()?.seek(seconds),
      /** The next song, playing if the room was. */
      next: () => {
        if (index >= 0 && index < queue.length - 1) {
          changeTrack(queue[index + 1].id)
        }
      },
      /** Back to the start of the song once it is under way, otherwise the song before. */
      previous: () => {
        if (useMusicPlayerStore.getState().player.currentTime > RESTART_AFTER_S || index <= 0) {
          controls()?.seek(0)
        } else {
          changeTrack(queue[index - 1].id)
        }
      },
      /** A song picked from the queue starts playing, for everyone. */
      select: (id) => changeTrack(id, true),
    }
  }, [code, index, queue, queryClient])

  // The same object for as long as nothing in it changes, so what it is passed to can be memoized
  return useMemo(
    () => ({
      music,
      queue,
      track,
      index,
      hasPrevious: index > 0,
      hasNext: index >= 0 && index < queue.length - 1,
      actions,
      refusal,
    }),
    [music, queue, track, index, actions, refusal],
  )
}
