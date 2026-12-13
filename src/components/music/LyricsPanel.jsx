import { MicVocal, RotateCcw, Search } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  activeLineIndex,
  LYRICS_STATUS,
  useLyrics,
  useLyricsFollowAlong,
} from '@/features/music/lyrics'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'

/** After the listener scrolls the lyrics themselves, they are left where they put them this long. */
const MANUAL_SCROLL_HOLD_MS = 4_000

function Message({ title, children }) {
  return (
    <div className="flex flex-col items-center px-4 py-8 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-white/[0.07]">
        <MicVocal className="size-6 text-brand" aria-hidden />
      </span>
      <p className="mt-3 font-medium">{title}</p>
      {children}
    </div>
  )
}

/** Who found the lyrics: they are credited wherever they are shown. */
function Credit({ source }) {
  if (!source) {
    return null
  }
  return <p className="mt-3 text-xs text-muted-foreground">Lyrics from {source}</p>
}

/**
 * The line being sung, filling from the left as it is sung (to the next line's start). It follows
 * the player in 4% steps, so it renders about 25 times a line, not at every tick. Reduced motion:
 * simply lit.
 */
function SungLine({ line, next }) {
  const end = next?.timeMs ?? line.timeMs + 5_000
  const progress = useMusicPlayerStore((state) => {
    const sung = (state.player.currentTime * 1000 - line.timeMs) / Math.max(end - line.timeMs, 1)
    return Math.round(Math.min(Math.max(sung, 0), 1) * 25) * 4
  })
  return (
    <span
      className="bg-clip-text text-transparent motion-reduce:bg-none! motion-reduce:text-foreground"
      style={{
        backgroundImage: `linear-gradient(90deg, var(--foreground) ${progress}%, oklch(0.96 0.012 75 / 0.42) ${progress}%)`,
      }}
    >
      {line.text || '♪'}
    </span>
  )
}

const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/**
 * Timed lyrics: the line being sung is lit and kept in the middle of the panel, also after a seek
 * or when the song changes. The panel scrolls itself, never the page; while the listener scrolls
 * it by hand, it leaves them be for a few seconds.
 */
export function SyncedLyrics({ lines }) {
  // Only a change of line renders this again, not every tick of the player
  const active = useMusicPlayerStore((state) =>
    activeLineIndex(lines, state.player.currentTime * 1000),
  )
  const containerRef = useRef(null)
  const lineRefs = useRef([])
  const heldUntil = useRef(0)

  useEffect(() => {
    const container = containerRef.current
    const line = lineRefs.current[Math.max(active, 0)]
    if (!container || !line || Date.now() < heldUntil.current) {
      return
    }
    const top = line.offsetTop - container.clientHeight / 2 + line.clientHeight / 2
    container.scrollTo?.({ top, behavior: prefersReducedMotion() ? 'instant' : 'smooth' })
  }, [active])

  const holdScroll = () => {
    heldUntil.current = Date.now() + MANUAL_SCROLL_HOLD_MS
  }

  return (
    <div
      ref={containerRef}
      // Scrolled by the listener, with a wheel, a finger or the keyboard
      onWheel={holdScroll}
      onTouchMove={holdScroll}
      onKeyDown={holdScroll}
      tabIndex={0}
      role="region"
      aria-label="Lyrics"
      className="relative max-h-80 overflow-y-auto rounded-xl px-1 py-24 outline-none [mask-image:linear-gradient(transparent,black_20%,black_80%,transparent)] focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {lines.map((line, index) => (
        <p
          key={`${line.timeMs}-${index}`}
          ref={(element) => {
            lineRefs.current[index] = element
          }}
          aria-current={index === active || undefined}
          className={`py-2 font-display font-bold tracking-tight text-balance transition-[color,font-size] duration-300 motion-reduce:transition-none ${
            index === active
              ? 'text-[1.75rem] leading-tight font-extrabold text-foreground sm:text-[2rem]'
              : index < active
                ? 'text-xl text-foreground/45 sm:text-2xl'
                : 'text-xl text-foreground/60 sm:text-2xl'
          }`}
        >
          {index === active ? <SungLine line={line} next={lines[index + 1]} /> : line.text || '♪'}
        </p>
      ))}
    </div>
  )
}

/**
 * Looking the song up by another name: titles of videos and files are often not the song's
 * ("track01", "Song (Official Video)"), and Spotify's links do not say who the artist is.
 * For this listener only.
 */
function SearchByName({ track, search, onSearch }) {
  const id = useId()
  const [title, setTitle] = useState(search?.title ?? track.title ?? '')
  const [artist, setArtist] = useState(search?.artist ?? track.artist ?? '')

  const submit = (event) => {
    event.preventDefault()
    if (title.trim()) {
      onSearch({ title: title.trim(), artist: artist.trim() })
    }
  }

  return (
    <form
      onSubmit={submit}
      aria-label="Search for the lyrics by name"
      className="mt-5 grid w-full max-w-md gap-3 text-left sm:grid-cols-[1fr_1fr_auto] sm:items-end"
    >
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-title`}>Song</Label>
        <Input
          id={`${id}-title`}
          value={title}
          maxLength={200}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-artist`}>Artist</Label>
        <Input
          id={`${id}-artist`}
          value={artist}
          maxLength={200}
          onChange={(event) => setArtist(event.target.value)}
        />
      </div>
      <Button type="submit" variant="secondary" disabled={!title.trim()}>
        <Search aria-hidden />
        Search
      </Button>
    </form>
  )
}

/**
 * The song gave only its title (a Spotify link) and the lyrics are those of the artist who has a
 * song of that title: said so, with a way to look it up by its real name if that is not it.
 */
function MatchedByTitle({ artist, track, search, onSearch }) {
  const [searching, setSearching] = useState(false)
  return (
    <div className="mt-3 text-xs text-muted-foreground">
      <p>
        Matched by the song’s title: {artist}’s song.{' '}
        {onSearch && track && !searching && (
          <button
            type="button"
            className="font-medium text-foreground underline underline-offset-2 hover:text-brand"
            onClick={() => setSearching(true)}
          >
            Not this song?
          </button>
        )}
      </p>
      {searching && <SearchByName track={track} search={search} onSearch={onSearch} />}
    </div>
  )
}

/** Timed lyrics while Spotify plays only its preview: the words, which cannot follow along. */
function PreviewLyrics({ lines }) {
  return (
    <div>
      <p className="text-sm text-muted-foreground">
        Spotify is playing its 30-second preview, so the lyrics do not follow along. Signed in to
        Spotify Premium in this browser, the whole song plays and they do.
      </p>
      <p className="mt-4 max-h-80 overflow-y-auto text-lg leading-relaxed whitespace-pre-line">
        {lines
          .map((line) => line.text)
          .filter(Boolean)
          .join('\n')}
      </p>
    </div>
  )
}

/**
 * What the lyrics panel shows for `lyrics` (see features/music/lyrics.js). Timed lyrics follow
 * the song; plain ones are shown as they are and are never made to look timed.
 *
 * @param onRetry     look again, after the lookup failed
 * @param onSearch    ({ title, artist }) look the song up by another name, after nothing was found
 *                    or when the lyrics were matched by the title alone
 * @param search      the name looked up, when it is not the song's own
 * @param followAlong false while the player cannot be followed (Spotify's preview): timed lyrics
 *                    are then shown as words
 */
export function LyricsView({
  track,
  lyrics,
  onRetry,
  onSearch,
  search = null,
  followAlong = true,
}) {
  const matched = lyrics.matchedArtist ? (
    <MatchedByTitle
      artist={lyrics.matchedArtist}
      track={track}
      search={search}
      onSearch={onSearch}
    />
  ) : null
  switch (lyrics.status) {
    case LYRICS_STATUS.idle:
      return (
        <Message title="No song playing">
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            Lyrics show here for the song that is playing.
          </p>
        </Message>
      )
    case LYRICS_STATUS.loading:
      return (
        <div role="status" aria-label="Looking for the lyrics" className="space-y-3 py-6">
          {['w-3/4', 'w-1/2', 'w-2/3', 'w-2/5'].map((width) => (
            <span
              key={width}
              className={`block h-5 rounded-full bg-white/10 motion-safe:animate-pulse ${width}`}
            />
          ))}
        </div>
      )
    case LYRICS_STATUS.synced:
      return (
        <div>
          {followAlong ? (
            <SyncedLyrics key={track?.id} lines={lyrics.lines} />
          ) : (
            <PreviewLyrics lines={lyrics.lines} />
          )}
          <Credit source={lyrics.source} />
          {matched}
        </div>
      )
    case LYRICS_STATUS.plain:
      return (
        <div>
          <p className="text-sm text-muted-foreground">
            These lyrics are not timed to this recording, so they do not follow along.
          </p>
          <p className="mt-4 max-h-80 overflow-y-auto text-lg leading-relaxed whitespace-pre-line">
            {lyrics.text}
          </p>
          <Credit source={lyrics.source} />
          {matched}
        </div>
      )
    case LYRICS_STATUS.instrumental:
      return (
        <Message title="An instrumental">
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            This song has no words. Enjoy the music.
          </p>
          <Credit source={lyrics.source} />
          {matched}
        </Message>
      )
    case LYRICS_STATUS.unavailable:
      return (
        <Message title="No lyrics found">
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {search
              ? `Nothing for “${search.title}”${search.artist ? ` by ${search.artist}` : ''} either. The music plays on.`
              : 'We could not find lyrics for this song. If it goes by another name, search for it.'}
          </p>
          {onSearch && track && <SearchByName track={track} search={search} onSearch={onSearch} />}
        </Message>
      )
    case LYRICS_STATUS.error:
    default:
      return (
        <Message title="Lyrics can’t be looked up right now">
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            The lyrics service did not answer. The music plays on.
          </p>
          {onRetry && (
            <Button variant="secondary" className="mt-4" onClick={onRetry}>
              <RotateCcw aria-hidden />
              Try again
            </Button>
          )}
        </Message>
      )
  }
}

/** The lyrics of one song; a new song starts afresh (key it by the song). */
function SongLyrics({ code, track }) {
  const [search, setSearch] = useState(null)
  const { retry, ...lyrics } = useLyrics(code, track, search)
  const followAlong = useLyricsFollowAlong(track)
  return (
    <LyricsView
      track={track}
      lyrics={lyrics}
      onRetry={retry}
      onSearch={setSearch}
      search={search}
      followAlong={followAlong}
    />
  )
}

/**
 * The lyrics of the song that is playing, looked up when the panel is first opened for it. The
 * panel only reads where the player is: opening and closing it never touches the music.
 */
export function LyricsPanel({ code, track }) {
  if (!track) {
    return <LyricsView track={null} lyrics={{ status: LYRICS_STATUS.idle }} />
  }
  return <SongLyrics key={track.id} code={code} track={track} />
}
