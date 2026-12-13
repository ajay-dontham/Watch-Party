import { useState } from 'react'
import { trackHue } from '@/features/music/musicState'
import { PLAYER_STATUS } from '@/services/video/playerState'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'

/** A number from a song's name, the same every time, to pick its drawn cover's motif. */
function seedOf(track) {
  const text = `${track?.title ?? ''}|${track?.artist ?? ''}|${track?.id ?? ''}`
  let hash = 7
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 33 + text.charCodeAt(i)) | 0
  }
  return Math.abs(hash)
}

const MOTIFS = ['sun', 'orbits', 'panes', 'road', 'waves']

/**
 * A cover drawn for a song that has no artwork (most uploads and audio links): a small poster in
 * the song's own colour (the room takes the same colour), with one of a few motifs and its title.
 * The same song always gets the same cover.
 */
export function GeneratedCover({ track, className = '', style }) {
  const hue = trackHue(track)
  const motif = MOTIFS[seedOf(track) % MOTIFS.length]
  const ground = `oklch(0.24 0.07 ${hue})`
  const main = `oklch(0.74 0.16 ${hue})`
  const second = `oklch(0.62 0.19 ${(hue + 40) % 360})`
  const deep = `oklch(0.34 0.09 ${(hue + 200) % 360})`
  const ink = 'oklch(0.96 0.012 75)'
  const title = (track?.title ?? '').toUpperCase().slice(0, 18)

  return (
    <svg
      viewBox="0 0 200 200"
      aria-hidden
      className={className}
      style={style}
      preserveAspectRatio="xMidYMid slice"
    >
      <rect width="200" height="200" fill={ground} />
      {motif === 'sun' && (
        <>
          <circle cx="100" cy="114" r="60" fill={main} />
          <circle cx="100" cy="114" r="60" fill={second} clipPath="inset(0 0 60% 0)" />
          {[120, 132, 146, 162].map((y, i) => (
            <rect key={y} x="30" y={y} width="140" height={3 + i * 2} fill={ground} />
          ))}
          <path d="M0 168 Q25 156 50 168 T100 168 T150 168 T200 168 V200 H0Z" fill={deep} />
        </>
      )}
      {motif === 'orbits' && (
        <>
          <circle cx="100" cy="108" r="62" fill="none" stroke={main} strokeWidth="2" />
          <circle cx="100" cy="108" r="38" fill="none" stroke={main} strokeWidth="2" />
          <circle cx="100" cy="108" r="14" fill={second} />
          <circle cx="162" cy="108" r="7" fill={main} />
          <circle cx="73" cy="80" r="5" fill={second} />
        </>
      )}
      {motif === 'panes' && (
        <>
          <rect x="28" y="40" width="68" height="68" fill={main} />
          <rect x="104" y="40" width="68" height="68" fill={second} />
          <rect x="28" y="116" width="68" height="68" fill={second} />
          <rect x="104" y="116" width="68" height="68" fill={deep} />
        </>
      )}
      {motif === 'road' && (
        <>
          <circle cx="100" cy="70" r="22" fill={main} />
          <path d="M100 84 L36 200 H164 Z" fill={deep} />
          <path d="M98 92 L94 200 H106 L102 92 Z" fill={main} />
        </>
      )}
      {motif === 'waves' && (
        <>
          {[70, 100, 130, 160].map((y, i) => (
            <path
              key={y}
              d={`M0 ${y} Q25 ${y - 14} 50 ${y} T100 ${y} T150 ${y} T200 ${y} V200 H0Z`}
              fill={i % 2 ? second : main}
              opacity={0.55 + i * 0.15}
            />
          ))}
        </>
      )}
      {title && (
        <text
          x="14"
          y="28"
          fill={ink}
          fontFamily="'Bricolage Grotesque Variable', sans-serif"
          fontWeight="800"
          fontSize="16"
          letterSpacing="-0.4"
        >
          {title}
        </text>
      )}
    </svg>
  )
}

/**
 * A track's cover: its artwork, or (without one, or when it does not load) a cover drawn for it.
 * Decorative: the title next to it says what the song is.
 */
export function TrackCover({ track, className = '' }) {
  const [failedUrl, setFailedUrl] = useState(null)
  const url = track?.artworkUrl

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
  return <GeneratedCover track={track} className={className} />
}

const isActive = (status) => status === PLAYER_STATUS.playing || status === PLAYER_STATUS.buffering

/**
 * The big cover of the song that is playing, with its record in the sleeve behind it: while the
 * music plays the record slides out and spins; when it pauses it stops and slides back. Motion-safe.
 */
export function NowPlayingArtwork({ track }) {
  const playing = useMusicPlayerStore((state) => isActive(state.player.status))

  return (
    // On a phone the cover leaves room beside it for the record to slide into
    <div aria-hidden className="relative aspect-square w-[76%] max-w-[22rem] select-none sm:w-full">
      {/* The record */}
      <span
        className={`absolute inset-[5%] rounded-full shadow-[0_30px_60px_-20px] shadow-black transition-transform duration-[1200ms] ease-[cubic-bezier(.2,.9,.25,1)] motion-reduce:transition-none ${
          playing ? 'translate-x-[30%]' : 'translate-x-[4%]'
        }`}
      >
        <span
          className={`block size-full rounded-full motion-safe:animate-[spin_4.5s_linear_infinite] ${
            playing ? '' : '[animation-play-state:paused]'
          }`}
          style={{
            background:
              'repeating-radial-gradient(circle at center, #0d0d10 0 2px, #18181d 2px 3.5px)',
          }}
        >
          <span
            className="absolute inset-[33%] rounded-full"
            style={{ background: 'var(--room-accent)' }}
          />
          <span className="absolute inset-[48%] rounded-full bg-background" />
        </span>
      </span>
      {/* The sleeve */}
      <TrackCover
        track={track}
        className="relative size-full rounded-md shadow-[0_40px_80px_-24px] shadow-black ring-1 ring-white/10"
      />
    </div>
  )
}
