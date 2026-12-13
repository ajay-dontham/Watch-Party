const EQUALIZER_DELAYS = ['0s', '-0.45s', '-0.2s', '-0.7s', '-0.35s', '-0.9s', '-0.1s']

/**
 * A row of equalizer bars, in the room's colour, that bounce while `active`. Decorative: hidden
 * from assistive technology, and still for people who ask for reduced motion.
 */
export function Equalizer({ bars = 5, active = true, className = '', barClassName = '' }) {
  return (
    <span aria-hidden className={`flex items-end gap-1 ${className}`}>
      {EQUALIZER_DELAYS.slice(0, bars).map((delay, index) => (
        <span
          key={index}
          style={{ animationDelay: delay }}
          className={`block h-full w-1.5 origin-bottom rounded-full bg-room-accent ${
            // (The animation scales with `transform`; `scale-y-*` would multiply with it, so it
            // is used only where the animation is not)
            active ? 'motion-safe:animate-equalizer motion-reduce:scale-y-50' : 'scale-y-25'
          } ${barClassName}`}
        />
      ))}
    </span>
  )
}
