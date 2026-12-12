import { HOME_SECTIONS } from '@/routes/paths'

const STEPS = [
  {
    title: 'Choose your party',
    text: 'Start a Video Party or a Music Party, signed in or as a guest. You are its host.',
  },
  {
    title: 'Share the code',
    text: 'Send the 6-character room code or the invite link to your friends. A room holds up to four people.',
  },
  {
    title: 'Press play',
    text: 'Pick a video, or add songs to the queue. From then on, everyone gets the same moment together.',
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
          Together in three steps
        </h2>

        <ol className="relative mt-12 grid gap-8 md:grid-cols-3">
          {/* The steps, joined by a line (beside each other only) */}
          <span
            aria-hidden
            className="absolute top-5 right-[16%] left-5 hidden h-px bg-linear-to-r from-primary/60 via-fuchsia-400/40 to-cyan-300/30 md:block"
          />
          {STEPS.map(({ title, text }, index) => (
            <li key={title} className="group relative">
              <span
                aria-hidden
                className="relative flex size-10 items-center justify-center rounded-full border border-primary/50 bg-card font-semibold text-brand transition duration-300 group-hover:border-primary group-hover:shadow-lg group-hover:shadow-primary/30 motion-safe:group-hover:scale-110"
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
