import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { VideoFrameArt } from '@/components/experience/PartyArt'
import { GeneratedCover } from '@/components/music/TrackArtwork'
import { ROOM_TYPE } from '@/constants/rooms'
import { experienceOf } from '@/features/rooms/experiences'

/** Shown at least this long, so that a room that opens at once still gets its moment... */
const MIN_VISIBLE_MS = 700
/** ...then it fades out over this long, revealing the room. */
const EXIT_MS = 450

const SCENES = {
  [ROOM_TYPE.video]: { line: 'Dimming the lights' },
  [ROOM_TYPE.music]: { line: 'Tuning in with everyone' },
}

/** A song's cover for the music scene (the room's own song is not known yet). */
const ENTERING_SONG = { id: 'entering', title: '' }

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/**
 * The scene's picture: a video's frame, or a song's cover with its record sliding out and
 * spinning. Drawn twice: sharp, and blurred far behind it, so its colours bloom into the page.
 */
function EnteringArt({ type }) {
  if (type === ROOM_TYPE.music) {
    return (
      <span className="relative block h-44 w-64 sm:h-52 sm:w-72">
        <span className="absolute top-[5%] left-[8%] aspect-square h-[90%] motion-safe:animate-[record-out_1.4s_cubic-bezier(.2,.9,.25,1)_both]">
          <span
            className="block size-full rounded-full motion-safe:animate-[spin_3s_linear_infinite]"
            style={{
              background: 'repeating-radial-gradient(circle, #0d0d10 0 2px, #18181d 2px 3.5px)',
            }}
          >
            <span className="absolute inset-[33%] rounded-full bg-room-accent" />
          </span>
        </span>
        <GeneratedCover
          track={ENTERING_SONG}
          className="relative aspect-square h-full w-auto rounded-md shadow-[0_30px_60px_-20px] shadow-black ring-1 ring-white/10"
        />
      </span>
    )
  }
  return (
    <VideoFrameArt className="aspect-video w-72 rounded-xl shadow-[0_30px_60px_-20px] shadow-black sm:w-80" />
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
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-background px-6 ${
        ready ? 'pointer-events-none' : ''
      } ${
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
        <span
          aria-hidden
          className="absolute -inset-1/2 -z-10 opacity-60 blur-[70px] saturate-[1.3] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-1000 [&>*]:size-full"
        >
          <EnteringArt type={experience.type} />
        </span>
        <EnteringArt type={experience.type} />
      </span>
      <p className="mt-9 text-xs font-semibold tracking-[0.2em] text-muted-foreground uppercase">
        {scene.line}
      </p>
      <p className="mt-2 font-display text-3xl font-extrabold tracking-tight">
        {experience.entering}
      </p>
      {/* How far along: unknown while the room loads, full once it is ready */}
      <span aria-hidden className="mt-6 block h-0.5 w-48 overflow-hidden rounded-full bg-white/15">
        <span
          className={`block h-full rounded-full bg-foreground transition-[width] duration-300 ${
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
