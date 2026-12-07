import { VideoPlayer } from '@/components/video/VideoPlayer'
import { useSyncedPlayback } from '@/features/playback/useSyncedPlayback'
import { useVideoPlayer } from '@/features/playback/useVideoPlayer'

/**
 * The room's video, played in step with everyone else: the player follows the room's playback
 * state, and this viewer's play, pause and seek go to the whole room.
 * Volume, mute and full screen stay this viewer's own.
 *
 * @param source      from resolveSource(). Render with `key={source.key}`.
 * @param playback    the room's playback state (room.playback)
 * @param canControl  whether this viewer may control playback in this room
 * @param fullscreen  full screen for an element around the player (see VideoPlayer)
 */
export function SyncedPlayer({ code, source, playback, canControl, fullscreen }) {
  const { mountRef, state, controls } = useVideoPlayer(source)
  const sync = useSyncedPlayback({
    code,
    playback,
    canControl,
    kind: source.kind,
    state,
    controls,
  })

  return (
    <>
      <VideoPlayer
        source={source}
        mountRef={mountRef}
        state={state}
        onPlay={sync.actions.play}
        onPause={sync.actions.pause}
        onSeek={sync.actions.seek}
        onVolumeChange={controls.setVolume}
        onMutedChange={controls.setMuted}
        canControl={sync.canAct}
        blocked={sync.blocked}
        onResume={sync.resume}
        fullscreen={fullscreen}
      />
      {sync.refusal && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {sync.refusal}
        </p>
      )}
    </>
  )
}
