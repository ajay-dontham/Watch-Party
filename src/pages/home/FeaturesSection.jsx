import { Crown, Link2, MessagesSquare, MonitorPlay, Timer, UserRound } from 'lucide-react'
import { HOME_SECTIONS } from '@/routes/paths'

const FEATURES = [
  {
    Icon: Timer,
    title: 'Synchronized playback',
    text: 'Play, pause or jump to a scene and everyone follows. Join late and you land on the same moment as the rest of the room.',
  },
  {
    Icon: MonitorPlay,
    title: 'Original quality',
    text: 'Videos play straight from their source and are never re-encoded, so picture and sound stay exactly as they were made.',
  },
  {
    Icon: Link2,
    title: 'Links, YouTube or your own file',
    text: 'Paste a direct video link or a YouTube link, or upload a video file of up to 2 GB for the room.',
  },
  {
    Icon: MessagesSquare,
    title: 'Chat while you watch',
    text: 'React together in the room chat. People who join later still see the recent messages.',
  },
  {
    Icon: UserRound,
    title: 'No account needed',
    text: 'Jump in as a guest with just a name, or create an account. Guests can host rooms too.',
  },
  {
    Icon: Crown,
    title: 'The host sets the rules',
    text: 'The host decides whether everyone can control playback or only they can. The room stays open as long as its host is there.',
  },
]

export function FeaturesSection() {
  return (
    <section
      id={HOME_SECTIONS.features}
      aria-labelledby="features-heading"
      className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24"
    >
      <div className="max-w-2xl">
        <h2 id="features-heading" className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Everything a watch party needs
        </h2>
        <p className="mt-4 text-lg text-muted-foreground">
          Built so the video is the star and the technology stays out of the way.
        </p>
      </div>

      <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(({ Icon, title, text }) => (
          <li
            key={title}
            className="rounded-2xl border bg-card p-6 transition-colors hover:border-primary/40"
          >
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary/15">
              <Icon className="size-5 text-brand" aria-hidden />
            </span>
            <h3 className="mt-5 font-medium">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
