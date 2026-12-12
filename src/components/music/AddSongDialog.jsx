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
    <div role="status" className="flex items-center gap-3 rounded-xl border bg-white/[0.03] p-3">
      <TrackCover
        track={{ title: preview.title, artist: preview.artist, artworkUrl: preview.artworkUrl }}
        className="size-14 shrink-0 rounded-lg"
        iconClassName="size-6"
      />
      <div className="min-w-0">
        <p className="truncate font-medium">{preview.title}</p>
        {preview.artist && (
          <p className="truncate text-sm text-muted-foreground">{preview.artist}</p>
        )}
        <p className="mt-0.5 text-xs text-muted-foreground">{name}</p>
      </div>
    </div>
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
    mutationFn: () => musicApi.addToQueue(code, link),
    onSuccess: (music) => {
      applyMusicState(queryClient, code, music)
      onAdded()
    },
  })

  const settled = text.trim() === link
  const preview = ready && settled ? lookup.data : null
  const canAdd = Boolean(preview?.playable) && !add.isPending
  const typedSomethingElse = settled && link !== '' && !ready

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (canAdd) {
          add.mutate()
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
      <FormError>{add.error?.message}</FormError>

      <Button type="submit" className="h-11 w-full" disabled={!canAdd}>
        {add.isPending ? (
          <>
            <LoaderCircle className="animate-spin" aria-hidden />
            Adding…
          </>
        ) : (
          <>
            <Plus aria-hidden />
            Add to queue
          </>
        )}
      </Button>
    </form>
  )
}

const wayClass =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[state=active]:bg-secondary data-[state=active]:text-foreground'

/**
 * The two ways to add a song: a link, or a file of one's own. The upload stays mounted while the
 * other way is shown (hidden only): switching to it must not cancel an upload under way.
 */
function AddSongWays({ code, onAdded, onUploadingChange }) {
  return (
    <Tabs.Root defaultValue="link">
      <Tabs.List aria-label="How to add a song" className="grid grid-cols-2 gap-2">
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
          <DialogTitle>Add a song</DialogTitle>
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
