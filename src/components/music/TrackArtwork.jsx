import { Music } from 'lucide-react'
import { useState } from 'react'
import { trackHue } from '@/features/music/musicState'
import { PLAYER_STATUS } from '@/services/video/playerState'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'

/**
 * A track's cover: its artwork, or (without one, or when it does not load) a cover drawn in the
 * track's own colour. Decorative: the title next to it says what the song is.
 */
export function TrackCover({ track, className = '', iconClassName = 'size-1/3' }) {
  const [failedUrl, setFailedUrl] = useState(null)
  const url = track?.artworkUrl
  const hue = trackHue(track)

  if (url && failedUrl !== url) {
    return (
      <img
        src={url}
        alt=""
        aria-hidden
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(url)}
        className={`object-cover ${className}`}
      />
    )
  }
  return (
    <span
      aria-hidden
      className={`flex items-center justify-center text-white/85 ${className}`}
      style={{
        background: `linear-gradient(135deg, oklch(0.6 0.2 ${hue}), oklch(0.32 0.14 ${(hue + 55) % 360}))`,
      }}
    >
      <Music className={iconClassName} />
    </span>
  )
}

const isActive = (status) => status === PLAYER_STATUS.playing || status === PLAYER_STATUS.buffering

/**
 * The big cover of the song that is playing, with a record behind it that slides out and spins
 * while the music plays, and stops where it is when it pauses. Motion-safe.
 */
export function NowPlayingArtwork({ track }) {
  const playing = useMusicPlayerStore((state) => isActive(state.player.status))

  return (
    <div aria-hidden className="relative mx-auto aspect-square w-full max-w-72 select-none">
      {/* The record */}
      <span
        className={`absolute inset-[6%] rounded-full shadow-[0_0_40px_-10px] shadow-black transition-transform duration-700 ease-out motion-reduce:transition-none ${
          playing ? 'translate-x-[15%]' : 'translate-x-[6%]'
        }`}
      >
        <span
          className={`block size-full rounded-full motion-safe:animate-spin-slow ${
            playing ? '' : '[animation-play-state:paused]'
          }`}
          style={{
            background:
              'repeating-radial-gradient(circle at center, #0b0b10 0 2px, #1a1a22 2px 4px)',
          }}
        >
          <span
            className="absolute inset-[36%] rounded-full"
            style={{ background: `oklch(0.65 0.18 var(--track-hue))` }}
          />
          <span className="absolute inset-[48%] rounded-full bg-slate-950" />
          <span className="absolute inset-0 rounded-full bg-linear-to-tr from-transparent via-white/10 to-transparent" />
        </span>
      </span>
      {/* The cover */}
      <TrackCover
        track={track}
        className={`relative size-full rounded-2xl shadow-2xl shadow-black/60 ring-1 ring-white/10 transition-transform duration-700 ease-out motion-reduce:transition-none ${
          playing ? 'motion-safe:-translate-x-[6%] motion-safe:scale-[1.02]' : ''
        }`}
      />
    </div>
  )
}
