import { GeneratedCover } from '@/components/music/TrackArtwork'

/**
 * Pictures that stand for the two kinds of party, drawn here (decorative): a frame of a video, a
 * mountain sunrise; and covers of songs, drawn the way the app draws covers for songs without
 * artwork. The songs are made up.
 */
const SAMPLE_SONGS = [
  { id: 'sample-1', title: 'Neon Tide', artist: 'The Night Shift' },
  { id: 'sample-2', title: 'Paper Planets', artist: 'Lumen and Vale' },
  { id: 'sample-3', title: 'Glasshouse', artist: 'Northbound' },
  { id: 'sample-4', title: 'Afterglow Avenue', artist: 'Kite Theory' },
]

export function VideoFrameArt({ className = '', playing = true }) {
  return (
    <svg
      viewBox="0 0 320 180"
      aria-hidden
      className={className}
      preserveAspectRatio="xMidYMid slice"
    >
      <rect width="320" height="180" fill="#f7d9bf" />
      <rect y="60" width="320" height="50" fill="#f3b48c" />
      <circle
        cx="214"
        cy="96"
        r="22"
        fill="#fff1d6"
        className={`motion-safe:animate-[sun-rise_10s_ease-in-out_infinite] ${
          playing ? '' : '[animation-play-state:paused]'
        }`}
      />
      <polygon points="0,130 70,70 130,120 190,60 260,115 320,80 320,180 0,180" fill="#7d6b9e" />
      <polygon points="0,150 90,100 160,140 240,95 320,140 320,180 0,180" fill="#4f4a7a" />
      <rect y="160" width="320" height="20" fill="#262645" />
    </svg>
  )
}

/** A few covers overlapping, as a queue looks. */
export function CoverStack({ className = '' }) {
  return (
    <span aria-hidden className={`relative block ${className}`}>
      {SAMPLE_SONGS.slice(0, 3).map((song, index) => (
        <GeneratedCover
          key={song.id}
          track={song}
          className="absolute top-[6%] aspect-square h-[88%] w-auto rounded-sm shadow-[-12px_0_24px_-6px] shadow-black/50"
          style={{ left: `${index * 24}%` }}
        />
      ))}
    </span>
  )
}

/**
 * The home page's collage: a song's cover with its record spinning behind it, a video's frame and
 * two more covers, floating at slightly different speeds.
 */
export function HeroCollage({ className = '' }) {
  const floating = 'motion-safe:animate-[party-float_7s_ease-in-out_infinite]'
  return (
    <div aria-hidden className={`relative aspect-[1.05] w-full select-none ${className}`}>
      <span
        className="absolute top-[14%] left-[30%] aspect-square w-[50%] rounded-full shadow-[0_30px_60px_-20px] shadow-black motion-safe:animate-[spin_6s_linear_infinite]"
        style={{
          background: 'repeating-radial-gradient(circle, #0d0d10 0 2px, #18181d 2px 3.5px)',
        }}
      >
        <span className="absolute inset-[34%] rounded-full bg-[oklch(0.74_0.16_32)]" />
      </span>
      <span
        className={`absolute top-[12%] left-[4%] w-[54%] ${floating}`}
        style={{ '--tilt': '-4deg' }}
      >
        <GeneratedCover
          track={SAMPLE_SONGS[0]}
          className="aspect-square w-full rounded-md shadow-[0_40px_80px_-20px] shadow-black ring-1 ring-white/10"
        />
      </span>
      <span
        className={`absolute top-0 right-0 w-[58%] ${floating}`}
        style={{ '--tilt': '6deg', animationDelay: '-2s', animationDuration: '8s' }}
      >
        <VideoFrameArt className="aspect-video w-full rounded-xl shadow-[0_30px_60px_-20px] shadow-black" />
      </span>
      <span
        className={`absolute right-[12%] bottom-[4%] w-[30%] ${floating}`}
        style={{ '--tilt': '-8deg', animationDelay: '-4s', animationDuration: '6s' }}
      >
        <GeneratedCover
          track={SAMPLE_SONGS[1]}
          className="aspect-square w-full rounded-sm shadow-[0_30px_60px_-20px] shadow-black"
        />
      </span>
      <span
        className={`absolute bottom-0 left-0 w-[26%] ${floating}`}
        style={{ '--tilt': '4deg', animationDelay: '-1s', animationDuration: '9s' }}
      >
        <GeneratedCover
          track={SAMPLE_SONGS[2]}
          className="aspect-square w-full rounded-sm shadow-[0_30px_60px_-20px] shadow-black"
        />
      </span>
    </div>
  )
}
