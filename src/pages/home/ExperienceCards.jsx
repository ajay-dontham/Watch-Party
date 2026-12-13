import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { CoverStack, VideoFrameArt } from '@/components/experience/PartyArt'
import { Button } from '@/components/ui/button'
import { ROOM_TYPE } from '@/constants/rooms'
import { experienceOf } from '@/features/rooms/experiences'
import { createRoomPath, HOME_SECTIONS, joinRoomPath } from '@/routes/paths'

const CARDS = [
  {
    type: ROOM_TYPE.video,
    title: 'Watch together',
    text: 'A YouTube link or your own video. Pause, skip and seek for everyone at once.',
    Art: ({ className }) => <VideoFrameArt className={`${className} rounded-xl`} />,
  },
  {
    type: ROOM_TYPE.music,
    title: 'Listen together',
    text: 'A shared queue from YouTube Music, Spotify or your own files, with lyrics that follow along.',
    Art: CoverStack,
  },
]

/** The two kinds of party, each shown by what it plays, with the ways to start or join one. */
export function ExperienceCards() {
  return (
    <section
      id={HOME_SECTIONS.parties}
      aria-label="Two kinds of party"
      className="mx-auto max-w-7xl scroll-mt-24 px-4 sm:px-8"
    >
      <ul className="grid gap-6 md:grid-cols-2">
        {CARDS.map(({ type, title, text, Art }, index) => {
          const experience = experienceOf(type)
          return (
            <li
              key={type}
              style={{ animationDelay: `${300 + index * 120}ms` }}
              className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700 motion-safe:fill-mode-both"
            >
              <article
                aria-labelledby={`${type}-party-heading`}
                className="group flex h-full flex-col gap-6 rounded-3xl border bg-white/[0.04] p-6 transition-transform duration-500 ease-[cubic-bezier(.2,1.1,.3,1)] sm:flex-row sm:items-center md:flex-col md:items-stretch xl:flex-row xl:items-center motion-safe:hover:-translate-y-1.5"
              >
                {/* Beside the words only where a card is wide enough for both (one column, or wide screens) */}
                <Art className="aspect-video w-full shrink-0 sm:w-52 md:w-full xl:w-52" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-[0.2em] text-brand uppercase">
                    {experience.partyLabel}
                  </p>
                  <h2
                    id={`${type}-party-heading`}
                    className="mt-2 font-display text-3xl font-extrabold tracking-tight"
                  >
                    {title}
                  </h2>
                  <p className="mt-2 text-pretty text-muted-foreground">{text}</p>
                  <div className="mt-5 flex flex-wrap gap-2.5">
                    <Button asChild>
                      <Link to={createRoomPath(type)}>
                        {experience.create}
                        <ArrowRight
                          className="transition-transform motion-safe:group-hover:translate-x-0.5"
                          aria-hidden
                        />
                      </Link>
                    </Button>
                    <Button asChild variant="outline">
                      <Link to={joinRoomPath(type)}>{experience.join}</Link>
                    </Button>
                  </div>
                </div>
              </article>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
