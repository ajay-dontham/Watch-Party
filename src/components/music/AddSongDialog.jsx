import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleAlert, ExternalLink, Link2, LoaderCircle, Plus, Upload } from 'lucide-react'
import { Tabs } from 'radix-ui'
import { useId, useState } from 'react'
import { FormError } from '@/components/common/FormFeedback'
import { TrackCover } from '@/components/music/TrackArtwork'
import { UploadSongForm } from '@/components/music/UploadSongForm'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { applyMusicState } from '@/features/music/musicCache'
import { providerLabel } from '@/features/music/musicState'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { musicApi } from '@/services/api/musicApi'
import { formatTime } from '@/utils/formatTime'

const LOOKUP_DELAY_MS = 400
const MAX_LINK_LENGTH = 2048

/** Something worth asking the backend about: a web address, or a Spotify song URI. */
function looksLikeSongLink(text) {
  return text.length <= MAX_LINK_LENGTH && /^(https?:\/\/\S+|spotify:track:\S+)$/i.test(text)
}

const NAMES = {
  JIOSAAVN: 'JioSaavn',
  APPLE_MUSIC: 'Apple Music',
}

/** The song a link is, as the backend found it: its cover, title, artist and source. */
function Preview({ preview }) {
  const name = NAMES[preview.provider] ?? providerLabel({ source: { provider: preview.provider } })

  if (!preview.playable) {
    return (
      <div
        role="status"
        className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm"
      >
        <p className="flex items-start gap-2">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <span>{preview.reason}</span>
        </p>
        {/* The listener can still go and listen there */}
        <a
          href={preview.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-flex items-center gap-1.5 rounded-sm font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Open in {name}
          <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </div>
    )
  }
  return (
    <div role="status" className="flex items-center gap-4">
      <TrackCover
        track={{ title: preview.title, artist: preview.artist, artworkUrl: preview.artworkUrl }}
        className="size-16 shrink-0 rounded-sm shadow-lg shadow-black/40 ring-1 ring-white/10"
      />
      <div className="min-w-0">
        <p className="truncate text-lg font-semibold">{preview.title}</p>
        {preview.artist && (
          <p className="truncate text-sm text-muted-foreground">{preview.artist}</p>
        )}
        <p className="mt-0.5 text-xs text-muted-foreground">{name}</p>
      </div>
    </div>
  )
}

/**
 * A Spotify song found on YouTube, where it plays in full for everyone (Spotify plays listeners
 * without Premium a 30-second preview): up to three versions to choose from, the first picked.
 */
function YouTubeMatches({ matches, picked, onPick }) {
  const name = useId()
  return (
    <fieldset className="space-y-3">
      <legend className="font-display text-xl font-extrabold tracking-tight">
        Play the whole song from YouTube?
      </legend>
      <p className="text-sm text-muted-foreground">
        Everyone hears it in full, in sync, without any account. Pick the right version.
      </p>
      <div className="space-y-2">
        {matches.map((match, index) => {
          const chosen = match.videoId === picked
          return (
            <label
              key={match.videoId}
              className={`flex cursor-pointer items-center gap-3.5 rounded-2xl border-[1.5px] p-2.5 pr-3.5 transition-colors motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:fill-mode-both ${
                chosen
                  ? 'border-foreground bg-white/[0.07]'
                  : 'border-white/12 hover:bg-white/[0.04]'
              }`}
              style={{ animationDelay: `${index * 70}ms` }}
            >
              <span className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-white/10">
                <img
                  src={match.thumbnailUrl}
                  alt=""
                  aria-hidden
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="size-full object-cover"
                />
                {match.durationMs > 0 && (
                  <span className="absolute right-1.5 bottom-1 rounded bg-black/80 px-1 text-[11px] tabular-nums">
                    {formatTime(match.durationMs / 1000)}
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm leading-snug font-semibold">
                  {match.title}
                </span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                  {match.channel}
                </span>
              </span>
              <input
                type="radio"
                name={name}
                checked={chosen}
                onChange={() => onPick(match.videoId)}
                className="size-5 shrink-0 accent-foreground"
              />
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

/** The form inside the dialog: paste, see what it is, add it. */
function AddSongForm({ code, onAdded }) {
  const queryClient = useQueryClient()
  const inputId = useId()
  const [text, setText] = useState('')
  const link = useDebouncedValue(text.trim(), LOOKUP_DELAY_MS)
  const ready = looksLikeSongLink(link)

  // Each link is looked up once; typing on cancels the lookup of what was there before
  const lookup = useQuery({
    queryKey: ['music-link', code, link],
    queryFn: ({ signal }) => musicApi.resolve(code, link, { signal }),
    enabled: ready,
    retry: false,
    staleTime: 5 * 60_000,
  })

  const add = useMutation({
    mutationFn: (url) => musicApi.addToQueue(code, url),
    onSuccess: (music) => {
      applyMusicState(queryClient, code, music)
      onAdded()
    },
  })

  const settled = text.trim() === link
  const preview = ready && settled ? lookup.data : null
  const canAdd = Boolean(preview?.playable) && !add.isPending
  const typedSomethingElse = settled && link !== '' && !ready
  // A Spotify link found on YouTube: which version is picked (the first, until another is)
  const matches = preview?.playable ? (preview.youtubeMatches ?? []) : []
  const [pickedFor, setPickedFor] = useState({ link: null, videoId: null })
  const picked =
    pickedFor.link === link && matches.some((match) => match.videoId === pickedFor.videoId)
      ? pickedFor.videoId
      : matches[0]?.videoId
  const pickedUrl = matches.find((match) => match.videoId === picked)?.url

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (canAdd) {
          add.mutate(pickedUrl ?? link)
        }
      }}
    >
      <div className="space-y-2">
        <label htmlFor={inputId} className="text-sm font-medium">
          Song link
        </label>
        <Input
          id={inputId}
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            add.reset()
          }}
          placeholder="Paste a song link here…"
          autoComplete="off"
          spellCheck={false}
          inputMode="url"
          autoFocus
          aria-describedby={`${inputId}-hint`}
        />
        <p id={`${inputId}-hint`} className="text-xs text-muted-foreground">
          YouTube, YouTube Music or Spotify songs, or a link to an audio file (MP3, M4A, AAC, WAV,
          FLAC, OGG, Opus).
        </p>
      </div>

      {typedSomethingElse && (
        <p className="text-sm text-destructive">Paste a link that starts with https://</p>
      )}
      {ready && settled && lookup.isFetching && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          Looking up the song…
        </p>
      )}
      {ready && settled && lookup.isError && <FormError>{lookup.error.message}</FormError>}
      {preview && <Preview preview={preview} />}
      {matches.length > 0 && (
        <YouTubeMatches
          matches={matches}
          picked={picked}
          onPick={(videoId) => setPickedFor({ link, videoId })}
        />
      )}
      <FormError>{add.error?.message}</FormError>

      <div className="flex flex-wrap gap-2.5">
        <Button type="submit" size="lg" className="flex-1 basis-60" disabled={!canAdd}>
          {add.isPending ? (
            <>
              <LoaderCircle className="animate-spin" aria-hidden />
              Adding…
            </>
          ) : (
            <>
              <Plus aria-hidden />
              {matches.length > 0 ? 'Add the whole song from YouTube' : 'Add to queue'}
            </>
          )}
        </Button>
        {matches.length > 0 && (
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="flex-1 basis-48"
            disabled={!canAdd}
            onClick={() => add.mutate(link)}
          >
            Keep Spotify&apos;s preview
          </Button>
        )}
      </div>
    </form>
  )
}

const wayClass =
  'inline-flex h-10 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground'

/**
 * The two ways to add a song: a link, or a file of one's own. The upload stays mounted while the
 * other way is shown (hidden only): switching to it must not cancel an upload under way.
 */
function AddSongWays({ code, onAdded, onUploadingChange }) {
  return (
    <Tabs.Root defaultValue="link">
      <Tabs.List
        aria-label="How to add a song"
        className="inline-grid grid-cols-2 gap-1 rounded-full bg-white/[0.07] p-1"
      >
        <Tabs.Trigger value="link" className={wayClass}>
          <Link2 className="size-4" aria-hidden />
          Paste a link
        </Tabs.Trigger>
        <Tabs.Trigger value="upload" className={wayClass}>
          <Upload className="size-4" aria-hidden />
          Upload a file
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="link" className="mt-5 outline-none">
        <AddSongForm code={code} onAdded={onAdded} />
      </Tabs.Content>
      <Tabs.Content
        value="upload"
        forceMount
        className="mt-5 outline-none data-[state=inactive]:hidden"
      >
        <UploadSongForm code={code} onAdded={onAdded} onUploadingChange={onUploadingChange} />
      </Tabs.Content>
    </Tabs.Root>
  )
}

/**
 * The "Add song" button and its dialog. A new form each time it opens. While a song uploads, the
 * dialog stays open (Escape, a click outside and its close button wait): closing it would cancel
 * the upload. The upload's own Cancel button does that on purpose.
 */
export function AddSongDialog({ code, size = 'sm' }) {
  const [open, setOpen] = useState(false)
  const [uploading, setUploading] = useState(false)

  const openChanged = (next) => {
    if (!next && uploading) {
      return
    }
    setOpen(next)
  }

  return (
    <Dialog open={open} onOpenChange={openChanged}>
      <DialogTrigger asChild>
        <Button size={size}>
          <Plus aria-hidden />
          Add song
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-3xl font-extrabold tracking-tight">
            Add a song
          </DialogTitle>
          <DialogDescription>
            {uploading
              ? 'Uploading. To close this, cancel the upload first.'
              : 'It joins the end of the queue, for everyone in the room.'}
          </DialogDescription>
        </DialogHeader>
        {open && (
          <AddSongWays
            code={code}
            onAdded={() => {
              setUploading(false)
              setOpen(false)
            }}
            onUploadingChange={setUploading}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
