import { Sparkles } from 'lucide-react'
import { Link } from 'react-router'
import { ExperienceCards } from '@/pages/home/ExperienceCards'
import { PATHS } from '@/routes/paths'

const inlineLinkClass =
  'rounded-sm font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50'

// Each line of the introduction comes in a moment after the one before
const entrance =
  'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 motion-safe:duration-700 motion-safe:fill-mode-both'
const after = (ms) => ({ animationDelay: `${ms}ms` })

/** The page's background: two soft lights drifting slowly, and a faint grid fading out. */
function HeroBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
      {/* Violet for video, fuchsia for music */}
      <div className="absolute -top-40 left-[10%] h-[30rem] w-[40rem] max-w-full rounded-full bg-primary/15 blur-3xl motion-safe:animate-aurora" />
      <div className="absolute -top-32 right-[5%] h-[26rem] w-[34rem] max-w-full rounded-full bg-fuchsia-500/10 blur-3xl motion-safe:animate-aurora-slow" />
      <div className="absolute top-[40%] left-[35%] h-[18rem] w-[28rem] max-w-full rounded-full bg-cyan-400/5 blur-3xl motion-safe:animate-aurora-slow" />
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: 'radial-gradient(rgb(255 255 255 / 0.07) 1px, transparent 1px)',
          backgroundSize: '22px 22px',
          maskImage: 'radial-gradient(ellipse 70% 55% at 50% 0%, black 25%, transparent 75%)',
        }}
      />
    </div>
  )
}

export function HeroSection() {
  return (
    <section className="relative isolate overflow-hidden">
      <HeroBackdrop />

      <div className="relative mx-auto max-w-6xl px-4 pt-16 pb-12 sm:px-6 sm:pt-24 sm:pb-16">
        <div className="mx-auto max-w-3xl text-center">
          <p
            style={after(0)}
            className={`inline-flex items-center gap-2 rounded-full border bg-card/60 px-3 py-1 text-sm text-muted-foreground backdrop-blur ${entrance}`}
          >
            <Sparkles className="size-4 text-brand" aria-hidden />
            Watch and listen together, wherever you are
          </p>

          <h1
            style={after(90)}
            className={`mt-6 text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl ${entrance}`}
          >
            Movies and music,{' '}
            <span className="bg-linear-to-r from-violet-300 via-fuchsia-300 to-cyan-200 bg-[length:200%_auto] bg-clip-text text-transparent motion-safe:animate-shimmer">
              perfectly in sync
            </span>
          </h1>

          <p
            style={after(180)}
            className={`mx-auto mt-6 max-w-2xl text-lg text-pretty text-muted-foreground ${entrance}`}
          >
            Start a Video Party to watch together or a Music Party to listen together. Everyone gets
            the same moment at the same time, in the original picture and sound.
          </p>
        </div>

        <div className="mt-12">
          <ExperienceCards />
        </div>

        <p
          style={after(520)}
          className={`mt-8 text-center text-sm text-muted-foreground ${entrance}`}
        >
          Have a code?{' '}
          <Link to={PATHS.joinRoom} className={inlineLinkClass}>
            Join with a code
          </Link>
          . No account?{' '}
          <Link to={PATHS.guest} className={inlineLinkClass}>
            Continue as a guest
          </Link>{' '}
          with just your name.
        </p>
      </div>
    </section>
  )
}
