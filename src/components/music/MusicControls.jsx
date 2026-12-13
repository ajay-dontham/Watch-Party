import { LoaderCircle, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { SeekBar, VolumeControl } from '@/components/video/PlayerControls'
import { PLAYER_STATUS } from '@/services/video/playerState'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'
import { formatTime } from '@/utils/formatTime'

const roundButton =
  'flex shrink-0 items-center justify-center rounded-full outline-none transition motion-reduce:transition-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40'

const isActive = (status) => status === PLAYER_STATUS.playing || status === PLAYER_STATUS.buffering
const isUnavailable = (status) => status === PLAYER_STATUS.loading || status === PLAYER_STATUS.error

/** The play button turns into pause and back with a short cross-fade of its two icons. */
function PlayPauseButton({ onPlay, onPause, disabled }) {
  const status = useMusicPlayerStore((state) => state.player.status)
  const playing = isActive(status)
  const loading = status === PLAYER_STATUS.loading && !disabled
  const iconClass =
    'absolute size-7 transition-[opacity,transform] duration-300 motion-reduce:transition-none'

  return (
    <button
      type="button"
      className={`${roundButton} relative size-20 bg-room-accent text-room-accent-foreground shadow-[0_18px_40px_-12px] shadow-room-accent/60 motion-safe:hover:scale-105 motion-safe:active:scale-95`}
      onClick={playing ? onPause : onPlay}
      disabled={disabled || isUnavailable(status)}
      aria-label={playing ? 'Pause' : 'Play'}
    >
      {loading ? (
        <LoaderCircle className="size-7 animate-spin" aria-hidden />
      ) : (
        <>
          <Play
            className={`${iconClass} translate-x-0.5 fill-current ${playing ? 'scale-50 rotate-90 opacity-0' : 'scale-100 opacity-100'}`}
            aria-hidden
          />
          <Pause
            className={`${iconClass} fill-current ${playing ? 'scale-100 opacity-100' : 'scale-50 -rotate-90 opacity-0'}`}
            aria-hidden
          />
        </>
      )}
    </button>
  )
}

/**
 * Previous, play or pause, next. Only what the listener may do is switched on. A song that cannot
 * be played can still be skipped.
 */
export function TransportControls({ actions, hasNext, canControl, canPlayTrack }) {
  const skipClass = `${roundButton} size-12 text-foreground hover:bg-white/10`
  return (
    <div className="flex items-center justify-center gap-4">
      <button
        type="button"
        className={skipClass}
        onClick={actions.previous}
        disabled={!canControl}
        aria-label="Previous song"
      >
        <SkipBack className="size-6 fill-current" aria-hidden />
      </button>
      <PlayPauseButton
        onPlay={actions.play}
        onPause={actions.pause}
        disabled={!canControl || !canPlayTrack}
      />
      <button
        type="button"
        className={skipClass}
        onClick={actions.next}
        disabled={!canControl || !hasNext}
        aria-label="Next song"
      >
        <SkipForward className="size-6 fill-current" aria-hidden />
      </button>
    </div>
  )
}

/** Where the song is: the bar (which seeks, for those who may), the time and the length. */
export function MusicProgress({ onSeek, canControl, fallbackDurationS = 0 }) {
  const { status, currentTime, duration, buffered } = useMusicPlayerStore((state) => state.player)
  // Until the player knows the length, the one the track came with
  const length = duration > 0 && Number.isFinite(duration) ? duration : fallbackDurationS
  const canSeek = canControl && !isUnavailable(status) && duration > 0 && Number.isFinite(duration)

  return (
    <div>
      <SeekBar
        currentTime={currentTime}
        duration={length}
        buffered={buffered}
        canSeek={canSeek}
        onSeek={onSeek}
        className="block [&::-webkit-slider-thumb]:transition-transform hover:[&::-webkit-slider-thumb]:scale-125"
      />
      <div className="mt-2.5 flex justify-between text-sm text-muted-foreground tabular-nums">
        <span>{formatTime(currentTime)}</span>
        <span>{formatTime(length)}</span>
      </div>
    </div>
  )
}

/**
 * This listener's own volume, kept for their next visit. `available` is false for a player whose
 * volume cannot be set from here (Spotify's): the device's own volume applies.
 */
export function MusicVolume({ available = true }) {
  const volume = useMusicPlayerStore((state) => state.volume)
  const muted = useMusicPlayerStore((state) => state.muted)
  const setVolume = useMusicPlayerStore((state) => state.setVolume)
  const setMuted = useMusicPlayerStore((state) => state.setMuted)

  return (
    <VolumeControl
      volume={volume}
      muted={muted}
      onVolumeChange={setVolume}
      onMutedChange={setMuted}
      disabled={!available}
    />
  )
}
