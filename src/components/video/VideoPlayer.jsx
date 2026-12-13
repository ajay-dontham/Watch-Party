import { CircleAlert, LoaderCircle, Play } from 'lucide-react'
import { useRef } from 'react'
import { Button } from '@/components/ui/button'
import { PlayerControls } from '@/components/video/PlayerControls'
import { useFullscreen } from '@/hooks/useFullscreen'
import { PLAYER_STATUS } from '@/services/video/playerState'
import { PLAYER_KIND } from '@/services/video/sources'

const SEEK_STEP_SECONDS = 5

function Spinner() {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <LoaderCircle className="size-10 animate-spin text-white/80" aria-hidden />
    </div>
  )
}

function ErrorPanel({ message }) {
  return (
    <div
      role="alert"
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 px-6 text-center"
    >
      <CircleAlert className="size-8 text-destructive" aria-hidden />
      <p className="max-w-md text-sm text-foreground">{message}</p>
    </div>
  )
}

const BLOCKED_MESSAGE =
  'The room is playing. Your browser needs a click before it starts the video.'

/**
 * The video player: the video itself on top, the control bar underneath.
 *
 * The controls sit below the picture, never over it. That keeps the whole picture visible, and
 * it is also what YouTube requires of a page that embeds its player.
 *
 * It shows a player and reports what the viewer does; what happens then is up to the caller
 * (in a room, the action goes to everyone: see SyncedPlayer).
 *
 * @param source      from resolveSource()
 * @param mountRef    from useVideoPlayer: the element the player fills
 * @param state       the player's state (see playerState.js)
 * @param onPlay, onPause, onSeek, onVolumeChange, onMutedChange  what the viewer did
 * @param canControl  false when this viewer may not play, pause or seek (volume and full screen
 *                    always work)
 * @param blocked     the video should be playing, but the browser will not start it without a click
 * @param onResume    called from that click
 * @param fullscreen  { isFullscreen, isSupported, toggle } from useFullscreen() for an element
 *                    around this player that outlives it (so changing the video stays full
 *                    screen); without it, the player itself goes full screen
 */
export function VideoPlayer({
  source,
  mountRef,
  state,
  onPlay,
  onPause,
  onSeek,
  onVolumeChange,
  onMutedChange,
  canControl = true,
  blocked = false,
  onResume,
  fullscreen: outerFullscreen,
}) {
  const containerRef = useRef(null)
  const ownFullscreen = useFullscreen(containerRef)
  const fullscreen = outerFullscreen ?? ownFullscreen

  const { status } = state
  // YouTube's player shows its own picture, spinner and errors; nothing may be drawn over it
  const isOwnSurface = source.kind !== PLAYER_KIND.youtube
  const isActive = status === PLAYER_STATUS.playing || status === PLAYER_STATUS.buffering
  const isUsable = status !== PLAYER_STATUS.loading && status !== PLAYER_STATUS.error
  const toggle = () => (isActive ? onPause() : onPlay())

  const onKeyDown = (event) => {
    // Leave keys alone while a control that uses them has focus
    if (
      event.target instanceof HTMLInputElement ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return
    }
    const playback = {
      k: toggle,
      ArrowLeft: () => onSeek(state.currentTime - SEEK_STEP_SECONDS),
      ArrowRight: () => onSeek(state.currentTime + SEEK_STEP_SECONDS),
    }
    const always = {
      m: () => onMutedChange(!state.muted),
      f: fullscreen.toggle,
    }
    const action = always[event.key] ?? (canControl && isUsable ? playback[event.key] : null)
    if (action) {
      event.preventDefault()
      action()
    }
  }

  return (
    <section
      ref={containerRef}
      aria-label={source.title ? `Video player: ${source.title}` : 'Video player'}
      onKeyDown={onKeyDown}
      className={`flex flex-col overflow-hidden bg-black ${
        fullscreen.isFullscreen
          ? 'h-full min-h-0 w-full flex-1'
          : 'rounded-[1.25rem] shadow-[0_40px_100px_-30px] shadow-black ring-1 ring-white/10'
      }`}
    >
      <div
        className={`relative w-full bg-black ${fullscreen.isFullscreen ? 'min-h-0 flex-1' : 'aspect-video'}`}
      >
        <div ref={mountRef} className="absolute inset-0" />

        {isOwnSurface && (
          <>
            {blocked ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/70 px-6 text-center">
                <p className="max-w-sm text-sm text-foreground">{BLOCKED_MESSAGE}</p>
                <Button size="lg" onClick={onResume}>
                  <Play className="fill-current" aria-hidden />
                  Join playback
                </Button>
              </div>
            ) : (
              // A big click target over our own <video>: click the picture to play or pause
              isUsable &&
              canControl && (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-hidden
                  onClick={toggle}
                  className="group absolute inset-0 flex cursor-pointer items-center justify-center"
                >
                  {status === PLAYER_STATUS.paused && (
                    <span className="flex size-16 items-center justify-center rounded-full bg-black/50 ring-1 ring-white/30 backdrop-blur transition-transform group-hover:scale-105">
                      <Play className="size-7 translate-x-0.5 fill-white text-white" />
                    </span>
                  )}
                </button>
              )
            )}
            {(status === PLAYER_STATUS.loading || status === PLAYER_STATUS.buffering) && (
              <Spinner />
            )}
            {status === PLAYER_STATUS.error && <ErrorPanel message={state.error} />}
          </>
        )}
      </div>

      {/* For YouTube, say below the player what cannot be drawn over it */}
      {!isOwnSurface && status === PLAYER_STATUS.error && (
        <p
          role="alert"
          className="flex items-start gap-2 bg-card px-4 pt-3 text-sm text-destructive"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {state.error}
        </p>
      )}
      {!isOwnSurface && blocked && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-card px-4 pt-3">
          <p className="text-sm text-foreground">{BLOCKED_MESSAGE}</p>
          <Button size="sm" onClick={onResume}>
            <Play className="fill-current" aria-hidden />
            Join playback
          </Button>
        </div>
      )}
      <p role="status" className="sr-only">
        {status === PLAYER_STATUS.loading && 'Loading the video'}
        {status === PLAYER_STATUS.buffering && 'Buffering'}
      </p>

      <PlayerControls
        state={state}
        onPlay={onPlay}
        onPause={onPause}
        onSeek={onSeek}
        onVolumeChange={onVolumeChange}
        onMutedChange={onMutedChange}
        canControl={canControl}
        fullscreen={fullscreen}
      />
    </section>
  )
}
