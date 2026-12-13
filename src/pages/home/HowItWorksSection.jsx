import { useId } from 'react'
import { Form } from 'react-router'
import { Button } from '@/components/ui/button'
import { HOME_SECTIONS, PATHS } from '@/routes/paths'

const STEPS = [
  { title: 'Pick a party', text: 'Watching or listening.' },
  { title: 'Share the code', text: 'Friends join from any browser.' },
  { title: 'Press play', text: 'Everyone, the same moment.' },
]

/** A code typed here opens the join page with it filled in (/join?code=…). */
function JoinByCode() {
  const id = useId()
  return (
    <Form
      method="get"
      action={PATHS.joinRoom}
      className="rounded-3xl border bg-white/[0.04] p-6"
      aria-labelledby={`${id}-title`}
    >
      <h2 id={`${id}-title`} className="font-display text-2xl font-extrabold tracking-tight">
        <label htmlFor={id}>Got a code?</label>
      </h2>
      <div className="mt-4 flex gap-2.5">
        <input
          id={id}
          name="code"
          placeholder="7A4GLQ"
          maxLength={6}
          autoComplete="off"
          spellCheck={false}
          className="h-12 min-w-0 flex-1 rounded-2xl border border-input bg-white/[0.04] px-4 font-mono text-lg tracking-[0.25em] uppercase outline-none placeholder:text-muted-foreground/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <Button type="submit" size="lg">
          Join
        </Button>
      </div>
    </Form>
  )
}

export function HowItWorksSection() {
  return (
    <section
      id={HOME_SECTIONS.howItWorks}
      aria-labelledby="how-it-works-title"
      className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 sm:px-8 sm:py-20"
    >
      <div className="flex flex-wrap items-start justify-between gap-10">
        <div className="min-w-0 flex-[999_1_36rem]">
          <h2 id="how-it-works-title" className="sr-only">
            How it works
          </h2>
          <ol className="grid gap-8 sm:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span
                  aria-hidden
                  className="font-display text-5xl font-extrabold text-foreground/45 tabular-nums"
                >
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h3 className="mt-2 text-lg font-semibold">{step.title}</h3>
                <p className="mt-1 text-muted-foreground">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
        <div className="min-w-0 flex-[1_1_20rem]">
          <JoinByCode />
        </div>
      </div>
    </section>
  )
}
