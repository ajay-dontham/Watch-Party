import { ArrowRight, Clapperboard, Music } from 'lucide-react'
import { Link } from 'react-router'
import { ExperienceArt } from '@/components/experience/ExperienceArt'
import { Button } from '@/components/ui/button'
import { ROOM_TYPE } from '@/constants/rooms'
import { experienceOf } from '@/features/rooms/experiences'
import { createRoomPath, joinRoomPath } from '@/routes/paths'

const CARDS = [
  {
    type: ROOM_TYPE.video,
    Icon: Clapperboard,
    tagline: 'Watch videos together with friends.',
    text: 'Paste a link, pick a YouTube video or upload your own file. Play, pause and seek together.',
    accent: 'text-brand',
    hover:
      'hover:border-violet-400/50 hover:shadow-violet-500/15 focus-within:border-violet-400/50',
    spotlight: 'rgb(167 139 250 / 0.14)',
  },
  {
    type: ROOM_TYPE.music,
    Icon: Music,
    tagline: 'Listen to music together with friends.',
    text: 'Pick the songs, press play, and everyone hears the same moment at the same time.',
    accent: 'text-fuchsia-300',
    hover:
      'hover:border-fuchsia-400/50 hover:shadow-fuchsia-500/15 focus-within:border-fuchsia-400/50',
    spotlight: 'rgb(232 121 249 / 0.13)',
  },
]

/**
 * A soft light under the pointer. The position is written straight to the card's style, so moving
 * the pointer renders nothing again.
 */
function followPointer(event) {
  const card = event.currentTarget
  const box = card.getBoundingClientRect()
  card.style.setProperty('--spot-x', `${event.clientX - box.left}px`)
  card.style.setProperty('--spot-y', `${event.clientY - box.top}px`)
}

/** The two ways to party: a card each, with its picture and the ways to create or join one. */
export function ExperienceCards() {
  return (
    <ul className="grid gap-6 md:grid-cols-2">
      {CARDS.map(({ type, Icon, tagline, text, accent, hover, spotlight }, index) => {
        const experience = experienceOf(type)
        return (
          <li
            key={type}
            style={{ animationDelay: `${260 + index * 130}ms` }}
            className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700 motion-safe:fill-mode-both"
          >
            <article
              aria-labelledby={`${type}-party-heading`}
              onPointerMove={followPointer}
              className={`group relative h-full overflow-hidden rounded-3xl border bg-card shadow-xl shadow-black/30 transition duration-300 hover:shadow-2xl motion-safe:hover:-translate-y-1 ${hover}`}
            >
              {/* Only where a pointer can hover: a touch screen has no pointer to follow */}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 z-10 hidden opacity-0 transition-opacity duration-300 group-hover:opacity-100 [@media(hover:hover)]:block"
                style={{
                  background: `radial-gradient(28rem circle at var(--spot-x, 50%) var(--spot-y, 0%), ${spotlight}, transparent 45%)`,
                }}
              />
              <div className="overflow-hidden">
                <ExperienceArt
                  type={type}
                  className="aspect-[16/9] w-full transition-transform duration-700 motion-safe:group-hover:scale-[1.04]"
                />
              </div>
              <div className="p-6 sm:p-7">
                <p
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.2em] uppercase ${accent}`}
                >
                  <Icon
                    className="size-4 transition-transform duration-300 motion-safe:group-hover:-rotate-6"
                    aria-hidden
                  />
                  {experience.partyLabel}
                </p>
                <h2
                  id={`${type}-party-heading`}
                  className="mt-3 text-2xl font-semibold tracking-tight text-balance"
                >
                  {tagline}
                </h2>
                <p className="mt-2 text-pretty text-muted-foreground">{text}</p>
                <div className="relative z-20 mt-6 flex flex-col gap-3 sm:flex-row">
                  <Button asChild className="shine h-11 px-5">
                    <Link to={createRoomPath(type)}>
                      {experience.create}
                      <ArrowRight
                        className="transition-transform motion-safe:group-hover:translate-x-0.5"
                        aria-hidden
                      />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" className="h-11 px-5">
                    <Link to={joinRoomPath(type)}>{experience.join}</Link>
                  </Button>
                </div>
              </div>
            </article>
          </li>
        )
      })}
    </ul>
  )
}
