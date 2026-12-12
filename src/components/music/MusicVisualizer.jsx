import { PLAYER_STATUS } from '@/services/video/playerState'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'

// Each bar moves at its own speed and starts at its own point, so the whole never looks like
// one block going up and down. Fixed values, so it looks the same on every render.
const BARS = Array.from({ length: 36 }, (_, index) => ({
  duration: 0.6 + ((index * 37) % 9) / 10,
  delay: -((index * 53) % 10) / 10,
  rest: 0.12 + ((index * 29) % 7) / 50,
}))

/**
 * An equalizer that moves with the music: bars dance while it plays, sway slowly while it loads,
 * and settle when it is paused. It follows the player's state only and never touches the sound
 * itself (no audio processing in between, so the music plays exactly as it is). Decorative.
 */
export function MusicVisualizer({ className = '' }) {
  const status = useMusicPlayerStore((state) => state.player.status)
  const playing = status === PLAYER_STATUS.playing
  const buffering = status === PLAYER_STATUS.buffering

  return (
    <div aria-hidden className={`flex h-12 items-end gap-[3px] ${className}`}>
      {BARS.map(({ duration, delay, rest }, index) => (
        <span
          key={index}
          className={`block h-full min-w-0 flex-1 origin-bottom rounded-full transition-[transform,opacity] duration-500 motion-reduce:transition-none ${
            // With reduced motion, a playing equalizer stands still at half height
            playing || buffering ? 'motion-safe:animate-equalizer motion-reduce:scale-y-50' : ''
          } ${buffering ? 'opacity-50' : 'opacity-90'}`}
          style={{
            background: `linear-gradient(to top, oklch(0.62 0.24 var(--track-hue)), oklch(0.85 0.12 calc(var(--track-hue) + 60)))`,
            animationDuration: `${buffering ? duration * 2.5 : duration}s`,
            animationDelay: `${delay}s`,
            // Still (paused, or reduced motion): a low, uneven skyline
            transform: playing || buffering ? undefined : `scaleY(${rest})`,
          }}
        />
      ))}
    </div>
  )
}
