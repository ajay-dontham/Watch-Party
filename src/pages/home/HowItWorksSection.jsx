import { HOME_SECTIONS } from '@/routes/paths'

const STEPS = [
  {
    title: 'Create a room',
    text: 'Sign in or continue as a guest, name your room and you are its host.',
  },
  {
    title: 'Share the code',
    text: 'Send the 6-character room code to your friends. A room holds up to four people.',
  },
  {
    title: 'Pick a video and press play',
    text: 'Paste a link or upload a file. From then on, everyone watches the same moment together.',
  },
]

export function HowItWorksSection() {
  return (
    <section
      id={HOME_SECTIONS.howItWorks}
      aria-labelledby="how-it-works-heading"
      className="border-y bg-card/40"
    >
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <h2 id="how-it-works-heading" className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Watching together in three steps
        </h2>

        <ol className="mt-12 grid gap-8 md:grid-cols-3">
          {STEPS.map(({ title, text }, index) => (
            <li key={title} className="relative">
              <span
                aria-hidden
                className="flex size-10 items-center justify-center rounded-full border border-primary/50 bg-primary/15 font-semibold text-brand"
              >
                {index + 1}
              </span>
              <h3 className="mt-5 text-lg font-medium">{title}</h3>
              <p className="mt-2 text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
