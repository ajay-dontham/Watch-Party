import { Clapperboard, Music } from 'lucide-react'
import { Link } from 'react-router'
import { Equalizer } from '@/components/experience/ExperienceArt'
import { Button } from '@/components/ui/button'
import { ROOM_TYPE } from '@/constants/rooms'
import { createRoomPath, PATHS } from '@/routes/paths'

export function GetStartedSection() {
  return (
    <section
      aria-labelledby="get-started-heading"
      className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24"
    >
      <div className="relative isolate overflow-hidden rounded-3xl border bg-linear-to-br from-primary/25 via-card to-card px-6 py-12 text-center sm:px-12 sm:py-16">
        {/* A light drifting through the card, and an equalizer keeping time in its corner */}
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -bottom-24 -z-10 size-80 rounded-full bg-fuchsia-500/15 blur-3xl motion-safe:animate-aurora-slow"
        />
        <Equalizer bars={5} className="absolute top-6 right-6 h-6 opacity-40" />

        <h2
          id="get-started-heading"
          className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl"
        >
          Ready when your friends are
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">
          Start a room in a few seconds. No downloads, and no account required.
        </p>

        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Button asChild className="shine h-12 px-6 text-base">
            <Link to={createRoomPath(ROOM_TYPE.video)}>
              <Clapperboard aria-hidden />
              Start a video party
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-12 px-6 text-base">
            <Link to={createRoomPath(ROOM_TYPE.music)}>
              <Music aria-hidden />
              Start a music party
            </Link>
          </Button>
        </div>
        <p className="mt-6 text-sm text-muted-foreground">
          No account?{' '}
          <Link
            to={PATHS.guest}
            className="rounded-sm font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Continue as a guest
          </Link>{' '}
          with just your name.
        </p>
      </div>
    </section>
  )
}
