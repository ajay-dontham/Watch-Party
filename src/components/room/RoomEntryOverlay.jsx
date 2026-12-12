import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ExperienceArt } from '@/components/experience/ExperienceArt'
import { ROOM_TYPE } from '@/constants/rooms'
import { experienceOf } from '@/features/rooms/experiences'

/** Shown at least this long, so that a room that opens at once still gets its moment... */
const MIN_VISIBLE_MS = 700
/** ...then it fades out over this long, revealing the room. */
const EXIT_MS = 450

const SCENES = {
  [ROOM_TYPE.video]: {
    backdrop: 'from-violet-950/95 via-background/95 to-background',
    bar: 'from-violet-400 to-indigo-300',
    line: 'Dimming the lights',
  },
  [ROOM_TYPE.music]: {
    backdrop: 'from-fuchsia-950/95 via-background/95 to-background',
    bar: 'from-fuchsia-400 to-cyan-300',
    line: 'Tuning in with everyone',
  },
}

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/** Sound waves leaving the music scene: rings that grow and fade, one after another. */
function SoundWaves() {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      {['0s', '-0.8s', '-1.6s'].map((delay) => (
        <span
          key={delay}
          style={{ animationDelay: delay }}
          className="absolute inset-0 rounded-3xl border border-fuchsia-300/40 opacity-0 motion-safe:animate-ripple"
        />
      ))}
    </span>
  )
}

/**
 * The transition into a room: a short video- or music-themed scene over the page while the room
 * is being entered. It never holds the room back: the room loads (and connects) underneath, and
 * the scene fades away once `ready`, after a short minimum so it does not just flicker.
 * People who ask for reduced motion see a still version, removed as soon as the room is ready.
 *
 * It is drawn straight into the page's body, so nothing around the room (a page fading in, say)
 * can move it or put it under the header.
 *
 * Render with `key` set to the room code, so another room gets its own transition.
 */
export function RoomEntryOverlay({ type, ready }) {
  const [phase, setPhase] = useState('entering') // 'entering' | 'leaving' | 'gone'
  const shownAt = useRef(0)
  const experience = experienceOf(type)
  const scene = SCENES[experience.type]

  useEffect(() => {
    shownAt.current = Date.now()
  }, [])

  // While the room loads the page behind the scene cannot be used: keyboard focus must not wander
  // onto links nobody can see. (The scene itself is outside the app's root, drawn into the body.)
  useEffect(() => {
    const app = document.getElementById('root')
    if (ready || !app) {
      return undefined
    }
    app.setAttribute('inert', '')
    return () => app.removeAttribute('inert')
  }, [ready])

  useEffect(() => {
    if (!ready) {
      return undefined
    }
    if (prefersReducedMotion()) {
      const timer = setTimeout(() => setPhase('gone'), 0)
      return () => clearTimeout(timer)
    }
    const wait = Math.max(MIN_VISIBLE_MS - (Date.now() - shownAt.current), 0)
    const leave = setTimeout(() => setPhase('leaving'), wait)
    const gone = setTimeout(() => setPhase('gone'), wait + EXIT_MS)
    return () => {
      clearTimeout(leave)
      clearTimeout(gone)
    }
  }, [ready])

  if (phase === 'gone') {
    return null
  }

  return createPortal(
    <div
      // While the room loads this is what the page says; once it is ready it is only decoration
      role={ready ? undefined : 'status'}
      aria-hidden={ready || undefined}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-linear-to-b px-6 backdrop-blur-sm ${
        scene.backdrop
      } ${ready ? 'pointer-events-none' : ''} ${
        phase === 'leaving'
          ? 'opacity-0 transition-opacity duration-[450ms] ease-out'
          : 'motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300'
      }`}
    >
      <span
        className={`relative block motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:duration-500 ${
          phase === 'leaving'
            ? 'motion-safe:scale-110 motion-safe:transition-transform motion-safe:duration-[450ms]'
            : ''
        }`}
      >
        {experience.type === ROOM_TYPE.music && <SoundWaves />}
        <ExperienceArt
          type={experience.type}
          className="aspect-video w-64 rounded-3xl border border-white/10 shadow-2xl shadow-black/60 sm:w-80"
        />
      </span>
      <p className="mt-8 text-lg font-medium tracking-tight">{experience.entering}</p>
      <p className="mt-1 text-sm text-muted-foreground">{scene.line}</p>
      {/* How far along: unknown while the room loads, full once it is ready */}
      <span aria-hidden className="mt-6 block h-1 w-40 overflow-hidden rounded-full bg-white/10">
        <span
          className={`block h-full rounded-full bg-linear-to-r transition-[width] duration-300 ${scene.bar} ${
            ready
              ? 'w-full'
              : 'w-1/3 motion-safe:animate-progress motion-reduce:w-full motion-reduce:opacity-50'
          }`}
        />
      </span>
    </div>,
    document.body,
  )
}
