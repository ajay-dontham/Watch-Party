import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { HeroCollage } from '@/components/experience/PartyArt'
import { Button } from '@/components/ui/button'
import { PATHS } from '@/routes/paths'

// Each part of the introduction comes in a moment after the one before
const entrance =
  'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700 motion-safe:fill-mode-both'
const after = (ms) => ({ animationDelay: `${ms}ms` })

/** The page's colour: what parties play (a coral sun, a blue sky, a pink dusk), blurred far back. */
function HeroBloom() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="absolute -top-32 -right-40 h-[44rem] w-[56rem] max-w-none opacity-50 blur-[110px] motion-safe:animate-[ambient-drift_18s_ease-in-out_infinite_alternate]">
        <span className="absolute top-[10%] left-[10%] size-[45%] rounded-full bg-[oklch(0.72_0.17_38)]" />
        <span className="absolute top-[5%] right-[10%] size-[38%] rounded-full bg-[oklch(0.6_0.12_235)]" />
        <span className="absolute right-[30%] bottom-[5%] size-[34%] rounded-full bg-[oklch(0.68_0.2_355)]" />
      </div>
      <svg className="absolute inset-0 size-full opacity-[0.08] mix-blend-overlay">
        <filter id="home-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.9"
            numOctaves="2"
            stitchTiles="stitch"
          />
        </filter>
        <rect width="100%" height="100%" filter="url(#home-grain)" />
      </svg>
    </div>
  )
}

export function HeroSection() {
  return (
    <section className="relative isolate overflow-hidden">
      <HeroBloom />
      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 pt-12 pb-14 sm:px-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:pt-20 lg:pb-20">
        <div>
          <p
            style={after(0)}
            className={`inline-flex items-center gap-2.5 text-sm text-muted-foreground ${entrance}`}
          >
            <span className="size-2 rounded-full bg-room-accent motion-safe:animate-pulse" />
            Videos and music, together, from anywhere
          </p>
          <h1
            style={after(80)}
            className={`mt-5 font-display text-6xl leading-[0.9] font-extrabold tracking-[-0.05em] sm:text-7xl xl:text-[6.5rem] ${entrance}`}
          >
            Press play <br />
            together.
          </h1>
          <p
            style={after(160)}
            className={`mt-7 max-w-xl text-lg leading-relaxed text-pretty text-muted-foreground sm:text-xl ${entrance}`}
          >
            Start a room, share its six-character code, and everyone sees and hears the same moment.
            No account needed to join.
          </p>
          <div style={after(240)} className={`mt-8 flex flex-wrap gap-3 ${entrance}`}>
            <Button asChild size="lg" className="h-14 px-7 text-base">
              <Link to={PATHS.createRoom}>
                Start a party
                <ArrowRight aria-hidden />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-14 px-7 text-base">
              <Link to={PATHS.joinRoom}>Join with a code</Link>
            </Button>
          </div>
          <p style={after(320)} className={`mt-6 text-sm text-muted-foreground ${entrance}`}>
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
        <HeroCollage className="mx-auto max-w-[34rem] motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-1000" />
      </div>
    </section>
  )
}
