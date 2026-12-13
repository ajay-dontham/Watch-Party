import { Maximize, Minimize, Pause, Play, RotateCcw, Volume1, Volume2, VolumeX } from 'lucide-react'
import { PLAYER_STATUS } from '@/services/video/playerState'
import { describeTime, formatTime } from '@/utils/formatTime'

// (Size and colours are not in the shared part: two classes for one property would leave the
// winner to the stylesheet's order, not this one)
const controlClass =
  'flex shrink-0 items-center justify-center rounded-full outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40'
const buttonClass = `${controlClass} size-10 text-foreground hover:bg-white/10`
const playButtonClass = `${controlClass} size-11 bg-foreground text-background hover:bg-foreground/85`

// A range input whose track shows progress: --fill (and optionally --loaded) are percentages
const sliderClass =
  'h-1.5 w-full cursor-pointer appearance-none rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-50 ' +
  'bg-[linear-gradient(to_right,var(--room-accent)_var(--fill),rgb(255_255_255/0.35)_var(--fill),rgb(255_255_255/0.35)_var(--loaded),rgb(255_255_255/0.15)_var(--loaded))] ' +
  '[&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white ' +
  '[&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white'

const percent = (part, whole) => `${whole > 0 ? Math.min(100, (part / whole) * 100) : 0}%`

const SEEK_KEY_SECONDS = 5

/**
 * The seek bar. Its range is in whole milliseconds: a browser rounds a range input's value to
 * its step, and a value that comes back different from the one React set looks to React like a
 * change by the viewer, which would seek to that rounded, outdated position. Whole numbers are
 * never rounded. Arrow keys are handled here (5 seconds; the default would be 1 ms).
 * Also the music room's progress bar; `className` places it (the video bar's layout by default).
 */
export function SeekBar({
  currentTime,
  duration,
  buffered,
  canSeek,
  onSeek,
  className = 'order-last basis-full sm:order-none sm:basis-auto',
}) {
  const max = canSeek ? Math.round(duration * 1000) : 0
  const value = canSeek ? Math.min(Math.round(currentTime * 1000), max) : 0

  const onKeyDown = (event) => {
    const targets = {
      ArrowLeft: currentTime - SEEK_KEY_SECONDS,
      ArrowDown: currentTime - SEEK_KEY_SECONDS,
      ArrowRight: currentTime + SEEK_KEY_SECONDS,
      ArrowUp: currentTime + SEEK_KEY_SECONDS,
      Home: 0,
      End: duration,
    }
    if (event.key in targets && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      onSeek(Math.min(Math.max(targets[event.key], 0), duration))
    }
  }

  return (
    <input
      type="range"
      className={`${sliderClass} ${className}`}
      style={{ '--fill': percent(currentTime, duration), '--loaded': percent(buffered, duration) }}
      min={0}
      max={max}
      value={value}
      onChange={(event) => onSeek(Number(event.target.value) / 1000)}
      onKeyDown={onKeyDown}
      disabled={!canSeek}
      aria-label="Seek"
      aria-valuetext={`${describeTime(currentTime)} of ${describeTime(duration)}`}
    />
  )
}

function PlayButton({ status, onPlay, onPause, disabled }) {
  const playing = status === PLAYER_STATUS.playing || status === PLAYER_STATUS.buffering
  const ended = status === PLAYER_STATUS.ended
  const Icon = playing ? Pause : ended ? RotateCcw : Play
  const label = playing ? 'Pause' : ended ? 'Play again' : 'Play'

  return (
    <button
      type="button"
      className={playButtonClass}
      onClick={playing ? onPause : onPlay}
      disabled={disabled}
      aria-label={label}
    >
      <Icon
        className={`size-5 ${playing || ended ? '' : 'translate-x-px fill-current'}`}
        aria-hidden
      />
    </button>
  )
}

/** Mute and volume. Also the music room's, where the volume is the listener's own as well. */
export function VolumeControl({ volume, muted, onVolumeChange, onMutedChange, disabled }) {
  const silent = muted || volume === 0
  const Icon = silent ? VolumeX : volume < 0.5 ? Volume1 : Volume2
  // In whole percent, for the same reason the seek bar is in whole milliseconds
  const shown = silent ? 0 : Math.round(volume * 100)
  const step = 5

  const onKeyDown = (event) => {
    const change = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step }[
      event.key
    ]
    if (change && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      onVolumeChange(Math.min(Math.max(shown + change, 0), 100) / 100)
    }
  }

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        className={buttonClass}
        onClick={() => (silent && volume === 0 ? onVolumeChange(0.5) : onMutedChange(!muted))}
        disabled={disabled}
        aria-label={silent ? 'Unmute' : 'Mute'}
      >
        <Icon className="size-5" aria-hidden />
      </button>
      {/* Phones set the volume with their own buttons */}
      <input
        type="range"
        className={`${sliderClass} hidden w-20 sm:block`}
        style={{ '--fill': `${shown}%`, '--loaded': '0%' }}
        min={0}
        max={100}
        value={shown}
        onChange={(event) => onVolumeChange(Number(event.target.value) / 100)}
        onKeyDown={onKeyDown}
        disabled={disabled}
        aria-label="Volume"
        aria-valuetext={`${shown} percent`}
      />
    </div>
  )
}

/**
 * The player's control bar: play or pause, the seek bar with times, volume and fullscreen.
 * It only shows state and reports what the viewer did; it knows nothing about where the video
 * comes from.
 *
 * `state` is a player state (see services/video/playerState.js). With `canControl` false, play
 * and seek are switched off (a viewer in a room where only the host controls playback); the
 * volume and full screen are the viewer's own and always work.
 */
export function PlayerControls({
  state,
  onPlay,
  onPause,
  onSeek,
  onVolumeChange,
  onMutedChange,
  canControl = true,
  fullscreen,
}) {
  const { status, currentTime, duration, buffered, volume, muted } = state
  const unavailable = status === PLAYER_STATUS.loading || status === PLAYER_STATUS.error
  const isLive = duration === Infinity
  const canSeek = canControl && !unavailable && !isLive && duration > 0
  const withHours = duration >= 3600

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-[oklch(0.15_0.01_275)] px-3 py-2.5 sm:flex-nowrap sm:px-4">
      <PlayButton
        status={status}
        onPlay={onPlay}
        onPause={onPause}
        disabled={unavailable || !canControl}
      />

      <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
        <span className="text-foreground">{formatTime(currentTime, { withHours })}</span>
        {' / '}
        {isLive ? 'Live' : formatTime(duration, { withHours })}
      </span>

      <SeekBar
        currentTime={currentTime}
        duration={duration}
        buffered={buffered}
        canSeek={canSeek}
        onSeek={onSeek}
      />

      <div className="ml-auto flex items-center sm:ml-0">
        <VolumeControl
          volume={volume}
          muted={muted}
          onVolumeChange={onVolumeChange}
          onMutedChange={onMutedChange}
          disabled={unavailable}
        />
        {fullscreen.isSupported && (
          <button
            type="button"
            className={buttonClass}
            onClick={fullscreen.toggle}
            aria-label={fullscreen.isFullscreen ? 'Exit full screen' : 'Full screen'}
          >
            {fullscreen.isFullscreen ? (
              <Minimize className="size-5" aria-hidden />
            ) : (
              <Maximize className="size-5" aria-hidden />
            )}
          </button>
        )}
      </div>
    </div>
  )
}
