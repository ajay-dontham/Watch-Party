import { CircleAlert, FileAudio, LoaderCircle, UploadCloud } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { FormError, SubmitButton } from '@/components/common/FormFeedback'
import { TrackCover } from '@/components/music/TrackArtwork'
import { Button } from '@/components/ui/button'
import {
  AUDIO_UPLOAD_ACCEPT,
  AUDIO_UPLOAD_MAX_LABEL,
  audioUploadProblem,
  extensionOf,
} from '@/constants/music'
import { readAudioMetadata } from '@/features/music/audioMetadata'
import { useUploadSong } from '@/features/music/useUploadSong'
import { formatRemaining, formatTime } from '@/utils/formatTime'

function formatSize(bytes) {
  const megabytes = bytes / (1024 * 1024)
  return megabytes >= 1024
    ? `${(megabytes / 1024).toFixed(1)} GB`
    : `${megabytes >= 10 ? megabytes.toFixed(0) : megabytes.toFixed(1)} MB`
}

/** "Holiday trip.flac" -> "Holiday trip" */
const nameWithoutExtension = (name) => name.replace(/\.[^.]+$/, '').trim() || name

function uploadErrorMessage(error) {
  switch (error.status) {
    case 403:
      return 'Only the host can add songs in this room.'
    case 404:
      return 'This music party has ended.'
    case 413:
      return `That file is too large. The limit is ${AUDIO_UPLOAD_MAX_LABEL}.`
    default:
      return error.message
  }
}

/** What will be uploaded: the song as its tags describe it, and the file. */
function FileCard({ file, metadata }) {
  const title = metadata?.title ?? nameWithoutExtension(file.name)
  const credits = [metadata?.artist, metadata?.album].filter(Boolean).join(' · ')
  const facts = [
    extensionOf(file.name).toUpperCase(),
    formatSize(file.size),
    metadata?.durationMs ? formatTime(metadata.durationMs / 1000) : null,
  ].filter(Boolean)

  return (
    <div className="flex items-center gap-3 rounded-xl border bg-white/[0.03] p-3">
      <TrackCover
        track={{ title, artist: metadata?.artist }}
        className="size-14 shrink-0 rounded-lg"
        iconClassName="size-6"
      />
      <div className="min-w-0">
        <p className="truncate font-medium">{title}</p>
        {credits && <p className="truncate text-sm text-muted-foreground">{credits}</p>}
        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
          <FileAudio className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{facts.join(' · ')}</span>
        </p>
      </div>
    </div>
  )
}

/**
 * Uploads a song from the person's own files: checked here first (kind, size), described from its
 * own tags, then sent as it is (never converted) and added to the queue.
 *
 * @param onUploadingChange (uploading) told when an upload starts and when it is over, so what
 *                          holds this form can keep it open meanwhile
 */
export function UploadSongForm({ code, onAdded, onUploadingChange }) {
  const upload = useUploadSong(code, { onSuccess: onAdded })
  const [file, setFile] = useState(null)
  const [problem, setProblem] = useState(null)
  const [metadata, setMetadata] = useState(null)
  const [reading, setReading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const picked = useRef(0) // which file the metadata being read belongs to
  const inputId = useId()
  const uploading = upload.isPending
  const percent = Math.round((upload.progress ?? 0) * 100)

  useEffect(() => {
    onUploadingChange?.(uploading)
  }, [uploading, onUploadingChange])

  const pick = async (chosen) => {
    const thisPick = (picked.current += 1)
    upload.reset()
    setFile(chosen ?? null)
    setMetadata(null)
    const why = chosen ? audioUploadProblem(chosen) : null
    setProblem(why)
    if (!chosen || why) {
      return
    }
    setReading(true)
    const read = await readAudioMetadata(chosen)
    if (thisPick === picked.current) {
      setMetadata(read)
      setReading(false)
    }
  }

  const submit = (event) => {
    event.preventDefault()
    if (!file) {
      setProblem('Choose an audio file first.')
      return
    }
    if (problem || reading || uploading) {
      return // nothing to send yet, or already sending: never twice
    }
    upload.mutate({
      file,
      details: {
        title: metadata?.title,
        artist: metadata?.artist,
        album: metadata?.album,
        durationMs: metadata?.durationMs ?? undefined,
      },
    })
  }

  return (
    <form noValidate className="space-y-5" onSubmit={submit}>
      <FormError>{upload.error && uploadErrorMessage(upload.error)}</FormError>

      <div
        className={`space-y-2 rounded-xl border border-dashed p-4 transition-colors ${
          dragging ? 'border-foreground bg-white/[0.06]' : 'border-input'
        }`}
        onDragOver={(event) => {
          if (!uploading) {
            event.preventDefault()
            setDragging(true)
          }
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          if (!uploading) {
            pick(event.dataTransfer.files?.[0])
          }
        }}
      >
        <label htmlFor={inputId} className="flex items-center gap-2 text-sm font-medium">
          <UploadCloud className="size-4 text-brand" aria-hidden />
          Audio file
        </label>
        <input
          id={inputId}
          type="file"
          accept={AUDIO_UPLOAD_ACCEPT}
          disabled={uploading}
          onChange={(event) => pick(event.target.files?.[0])}
          aria-invalid={problem ? true : undefined}
          aria-describedby={`${inputId}-help`}
          className="block w-full cursor-pointer rounded-lg border border-input bg-input/30 text-sm text-muted-foreground outline-none file:mr-3 file:cursor-pointer file:border-0 file:bg-secondary file:px-4 file:py-2.5 file:text-sm file:font-medium file:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-60"
        />
        <p id={`${inputId}-help`} className="text-xs text-muted-foreground">
          MP3, M4A, AAC, WAV, FLAC, OGG or Opus, up to {AUDIO_UPLOAD_MAX_LABEL}, or drop it here. It
          plays exactly as it is, in its original quality, for as long as the room is open.
        </p>
      </div>

      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      {reading && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          Reading the song…
        </p>
      )}
      {file && !problem && !reading && <FileCard file={file} metadata={metadata} />}
      {metadata?.playableHere === false && (
        <p role="status" className="flex items-start gap-2 text-sm text-warning">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          This browser cannot play this file. Everyone whose browser can will still hear it.
        </p>
      )}

      {uploading && (
        <div className="space-y-2">
          <div
            role="progressbar"
            aria-label="Upload progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width]"
              style={{ width: `${percent}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
            <span>
              {percent < 100
                ? `Uploading… ${percent}%`
                : 'Almost done: the server is checking and saving it…'}
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={upload.cancel}>
              Cancel
            </Button>
          </div>
          {upload.stats && (
            <p className="text-xs text-muted-foreground">
              {formatSize(upload.stats.loaded)} of {formatSize(upload.stats.total)}
              {upload.stats.speedBps > 0 ? ` · ${formatSize(upload.stats.speedBps)}/s` : ''}
              {upload.stats.etaSeconds != null && upload.stats.speedBps > 0
                ? ` · ${formatRemaining(upload.stats.etaSeconds)} left`
                : ''}
            </p>
          )}
        </div>
      )}

      <SubmitButton pending={uploading} pendingLabel="Uploading…" disabled={reading || uploading}>
        {upload.error ? 'Try again' : 'Upload and add to queue'}
      </SubmitButton>
    </form>
  )
}
