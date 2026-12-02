import { ArrowRight, Sparkles } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { RoomPreview } from '@/pages/home/RoomPreview'
import { PATHS } from '@/routes/paths'

export function HeroSection() {
  return (
    <section className="relative overflow-hidden">
      {/* Soft spotlight behind the headline */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-[32rem] w-[64rem] -translate-x-1/2 rounded-full bg-primary/15 blur-3xl"
      />

      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border bg-card/60 px-3 py-1 text-sm text-muted-foreground">
            <Sparkles className="size-4 text-brand" aria-hidden />
            Watch together, wherever you are
          </p>

          <h1 className="mt-6 text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">
            Movie night,{' '}
            <span className="bg-linear-to-r from-violet-300 to-fuchsia-300 bg-clip-text text-transparent">
              perfectly in sync
            </span>
          </h1>

          <p className="mt-6 max-w-xl text-lg text-pretty text-muted-foreground">
            Create a room, share the code and press play. Everyone sees the same moment at the same
            time, in the video&apos;s original picture and sound.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button asChild className="h-12 px-6 text-base">
              <Link to={PATHS.createRoom}>
                Create a watch party
                <ArrowRight aria-hidden />
              </Link>
            </Button>
            <Button asChild variant="outline" className="h-12 px-6 text-base">
              <Link to={PATHS.joinRoom}>Join with a code</Link>
            </Button>
          </div>

          <p className="mt-5 text-sm text-muted-foreground">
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

        <RoomPreview />
      </div>
    </section>
  )
}
