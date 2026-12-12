import { memo, useEffect, useMemo, useRef } from 'react'
import {
  musicBufferingDestination,
  musicEndedDestination,
  musicPlaybackDestination,
  playbackOfMusic,
} from '@/features/music/musicSync'
import { useMusicPlayer } from '@/features/music/useMusicPlayer'
import { useSyncedPlayback } from '@/features/playback/useSyncedPlayback'
import { MUSIC_PLAYER_KIND } from '@/services/music/musicSources'
import { PLAYER_STATUS } from '@/services/video/playerState'
import { SOCKET_STATUS } from '@/services/websocket/roomSocket'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'
import { useRoomStore } from '@/stores/roomStore'

// How each kind of player is shown. An <audio> element shows nothing. YouTube's player must be
// visible and at least 200 by 200 pixels (YouTube's developer policies). Spotify's embed is the
// compact one, 152 pixels high.
const MOUNT_CLASSES = {
  [MUSIC_PLAYER_KIND.audio]: 'hidden',
  [MUSIC_PLAYER_KIND.youtube]:
    'aspect-video min-h-[200px] w-full overflow-hidden rounded-2xl bg-black',
  [MUSIC_PLAYER_KIND.spotify]: 'h-[152px] w-full overflow-hidden rounded-xl',
}

/** A player that waits for data this long is reported to the room (shorter waits are not news). */
export const BUFFERING_REPORT_DELAY_MS = 1_000

const send = (destination, body) => useRoomStore.getState().socket?.send(destination, body) ?? false

/** Where a player that ended stopped: the song's length, as this player knows it. */
function endPositionMs({ duration, currentTime }) {
  const seconds = Number.isFinite(duration) && duration > 0 ? duration : currentTime
  return Math.max(Math.round(seconds * 1000), 0)
}

/**
 * Tells the room what only this listener's player knows: that the song reached its end (from
 * listeners who may control the music; the first such report moves the room on, see
 * MusicService.trackEnded), and that it is waiting for data (from everyone, for the others to see).
 */
function usePlayerReports({ code, trackId, state, canControl, roomPlaying }) {
  const endReported = useRef(false)
  const bufferingReported = useRef(false)
  // A report that could not be sent (the connection was down as the song ended) goes once it is
  // back: an ended player says nothing more by itself. The server ignores it if the room moved on
  const connected = useRoomStore((live) => live.connection === SOCKET_STATUS.connected)

  useEffect(() => {
    if (state.status !== PLAYER_STATUS.ended) {
      endReported.current = false
      return
    }
    if (!endReported.current && canControl && roomPlaying && connected) {
      endReported.current = send(musicEndedDestination(code), {
        trackId,
        positionMs: endPositionMs(state),
      })
    }
  }, [state, canControl, roomPlaying, connected, code, trackId])

  useEffect(() => {
    if (state.status !== PLAYER_STATUS.buffering) {
      if (bufferingReported.current) {
        bufferingReported.current = false
        send(musicBufferingDestination(code), { buffering: false })
      }
      return undefined
    }
    const timer = setTimeout(() => {
      bufferingReported.current = send(musicBufferingDestination(code), { buffering: true })
    }, BUFFERING_REPORT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [state.status, code])

  // A player that goes away while waiting is not waiting any more
  useEffect(
    () => () => {
      if (bufferingReported.current) {
        send(musicBufferingDestination(code), { buffering: false })
      }
    },
    [code],
  )
}

/**
 * Runs the player of the room's current song, in step with everyone else, and hands the room's
 * controls to the rest of the page (through useMusicPlayerStore). Play, pause and seek go to the
 * whole room (useSyncedPlayback, the engine video rooms use); the player follows the room's state:
 * where the song should be by now, by the server's clock, corrected by small changes of speed
 * (for an <audio> element) or by seeking.
 *
 * Render with `key={source.key}`: it is replaced when the song changes, and by nothing else.
 * Switching between the queue, the lyrics and the people, chat messages, or people coming and
 * going never touch it, so the music never stops or restarts because of them.
 *
 * @param track      the room's current song
 * @param music      the room's music state (its playback is what the player follows)
 * @param canControl whether this listener may control the room's music
 */
export const MusicPlayerHost = memo(function MusicPlayerHost({
  code,
  source,
  track,
  music,
  canControl,
}) {
  const { mountRef, state, controls } = useMusicPlayer(source)
  const { playing, positionMs, playbackRate, updatedAt, updatedBy, playbackVersion } = music
  const playback = useMemo(
    () =>
      playbackOfMusic(
        { playing, positionMs, playbackRate, updatedAt, updatedBy, playbackVersion },
        track.id,
      ),
    [track.id, playing, positionMs, playbackRate, updatedAt, updatedBy, playbackVersion],
  )
  const sync = useSyncedPlayback({
    code,
    playback,
    canControl,
    kind: source.kind,
    state,
    controls,
    destination: musicPlaybackDestination(code),
    commandFields: { trackId: track.id },
    // Only an <audio> element plays at any speed; YouTube's and Spotify's players are put right by seeking
    canNudgeRate: source.kind === MUSIC_PLAYER_KIND.audio,
  })
  usePlayerReports({ code, trackId: track.id, state, canControl, roomPlaying: playing })

  useEffect(() => {
    const store = useMusicPlayerStore.getState()
    store.setControls(sync.actions)
    return () => store.setControls(null)
  }, [sync.actions])

  useEffect(() => {
    useMusicPlayerStore.getState().setBlocked(sync.blocked)
  }, [sync.blocked])
  useEffect(() => () => useMusicPlayerStore.getState().setBlocked(false), [])

  return (
    <div
      ref={mountRef}
      data-testid="music-player"
      data-kind={source.kind}
      className={MOUNT_CLASSES[source.kind] ?? 'hidden'}
    />
  )
})
