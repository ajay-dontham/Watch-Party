import { Music, Music2, Play } from 'lucide-react'
import { ROOM_TYPE } from '@/constants/rooms'

/*
 * Decorative pictures of the two room experiences, drawn with CSS (no images to download):
 * a cinema screen for video rooms, a spinning record with an equalizer for music rooms.
 * Used on the home page cards and while a room is being entered. Purely illustrative, so hidden
 * from assistive technology; every animation is motion-safe.
 */

const EQUALIZER_DELAYS = ['0s', '-0.45s', '-0.2s', '-0.7s', '-0.35s', '-0.9s', '-0.1s']
const NOTES = [
  { Icon: Music, className: 'left-[12%] bottom-[18%] size-5', delay: '0s' },
  { Icon: Music2, className: 'right-[14%] bottom-[30%] size-6', delay: '-1.1s' },
  { Icon: Music, className: 'left-[42%] bottom-[8%] size-4', delay: '-2s' },
]

/** A row of equalizer bars that bounce while `active`. */
export function Equalizer({ bars = 5, active = true, className = '', barClassName = '' }) {
  return (
    <span aria-hidden className={`flex items-end gap-1 ${className}`}>
      {EQUALIZER_DELAYS.slice(0, bars).map((delay, index) => (
        <span
          key={index}
          style={{ animationDelay: delay }}
          className={`block h-full w-1.5 origin-bottom rounded-full bg-linear-to-t from-fuchsia-500 to-cyan-300 ${
            // (The animation scales with `transform`; `scale-y-*` would multiply with it, so it
            // is used only where the animation is not)
            active ? 'motion-safe:animate-equalizer motion-reduce:scale-y-50' : 'scale-y-25'
          } ${barClassName}`}
        />
      ))}
    </span>
  )
}

/** A cinema screen with a play button and a beam of projector light. */
function VideoArt({ className = '' }) {
  return (
    <div aria-hidden className={`relative isolate overflow-hidden select-none ${className}`}>
      <div className="absolute inset-0 bg-linear-to-br from-violet-950 via-slate-950 to-indigo-950" />
      {/* Film perforations along the top and bottom edges */}
      {['top-2', 'bottom-2'].map((edge) => (
        <div key={edge} className={`absolute inset-x-3 ${edge} flex justify-between`}>
          {Array.from({ length: 12 }, (_, index) => (
            <span key={index} className="h-1.5 w-2.5 rounded-sm bg-white/10" />
          ))}
        </div>
      ))}
      {/* The screen */}
      <div className="absolute inset-x-[12%] inset-y-[20%] overflow-hidden rounded-lg border border-white/15 bg-linear-to-br from-violet-500/25 via-indigo-500/10 to-fuchsia-500/20 shadow-[0_0_60px_-10px] shadow-violet-500/50">
        <span className="absolute inset-y-0 left-0 w-1/3 bg-linear-to-r from-transparent via-white/15 to-transparent motion-safe:animate-screen-sweep" />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="absolute size-16 rounded-full bg-violet-400/25 blur-md motion-safe:animate-glow-pulse" />
          <span className="relative flex size-12 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/30 backdrop-blur">
            <Play className="size-5 translate-x-0.5 fill-white text-white" />
          </span>
        </span>
      </div>
    </div>
  )
}

/** A record that spins, an equalizer, and notes drifting up. */
function MusicArt({ className = '' }) {
  return (
    <div aria-hidden className={`relative isolate overflow-hidden select-none ${className}`}>
      <div className="absolute inset-0 bg-linear-to-br from-fuchsia-950 via-slate-950 to-cyan-950" />
      <div className="absolute -top-1/3 -right-1/4 size-2/3 rounded-full bg-fuchsia-500/20 blur-3xl" />

      <div className="absolute inset-0 flex items-center justify-center gap-[8%]">
        {/* The record: grooves drawn with a repeating gradient, a coloured label in the middle */}
        <span
          className="relative block aspect-square h-[62%] rounded-full shadow-[0_0_50px_-12px] shadow-fuchsia-500/60 motion-safe:animate-spin-slow"
          style={{
            background:
              'repeating-radial-gradient(circle at center, #0b0b10 0 2px, #17171f 2px 4px)',
          }}
        >
          <span className="absolute inset-[34%] rounded-full bg-linear-to-br from-fuchsia-400 to-cyan-400" />
          <span className="absolute inset-[47%] rounded-full bg-slate-950" />
          <span className="absolute inset-0 rounded-full bg-linear-to-tr from-transparent via-white/10 to-transparent" />
        </span>
        <Equalizer bars={5} className="h-[38%]" />
      </div>

      {NOTES.map(({ Icon, className: placement, delay }) => (
        <Icon
          key={delay}
          style={{ animationDelay: delay }}
          className={`absolute text-fuchsia-200/70 opacity-0 motion-safe:animate-float-note motion-reduce:opacity-60 ${placement}`}
        />
      ))}
    </div>
  )
}

/** The picture of a room type. */
export function ExperienceArt({ type, className }) {
  return type === ROOM_TYPE.music ? (
    <MusicArt className={className} />
  ) : (
    <VideoArt className={className} />
  )
}
