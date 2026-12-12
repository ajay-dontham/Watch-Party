import {
  Crown,
  Link2,
  ListMusic,
  MessagesSquare,
  MicVocal,
  MonitorPlay,
  Timer,
  UserRound,
} from 'lucide-react'
import { HOME_SECTIONS } from '@/routes/paths'

const FEATURES = [
  {
    Icon: Timer,
    title: 'Synchronized playback',
    text: 'Play, pause, seek or skip and everyone follows. Join late or reconnect and you land on the same moment as the rest of the room.',
  },
  {
    Icon: MonitorPlay,
    title: 'Original quality',
    text: 'Videos and songs play straight from their source and are never re-encoded, so picture and sound stay exactly as they were made.',
  },
  {
    Icon: Link2,
    title: 'Videos from links, YouTube or a file',
    text: 'Paste a direct video link or a YouTube link, or upload a video file of up to 2 GB for the room.',
  },
  {
    Icon: ListMusic,
    title: 'Songs from YouTube Music, Spotify or a file',
    text: 'Build a shared queue from links, or upload your own MP3, FLAC, WAV and more. Everyone sees what plays next.',
  },
  {
    Icon: MicVocal,
    title: 'Lyrics that follow along',
    text: 'Music rooms show the words of the song that is playing, lighting each line as it is sung.',
  },
  {
    Icon: MessagesSquare,
    title: 'Chat while you watch or listen',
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
          Everything a party needs
        </h2>
        <p className="mt-4 text-lg text-muted-foreground">
          Built so the video or the song is the star, and the technology stays out of the way.
        </p>
      </div>

      <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map(({ Icon, title, text }) => (
          <li
            key={title}
            className="group rounded-2xl border bg-card p-6 transition duration-300 hover:border-primary/40 hover:bg-card/80 hover:shadow-lg hover:shadow-primary/10 motion-safe:hover:-translate-y-0.5"
          >
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary/15 transition duration-300 group-hover:bg-primary/25">
              <Icon
                className="size-5 text-brand transition-transform duration-300 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-6"
                aria-hidden
              />
            </span>
            <h3 className="mt-5 font-medium">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
