import { zodResolver } from '@hookform/resolvers/zod'
import { FileVideo, Link2, Upload } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { FormError, SubmitButton } from '@/components/common/FormFeedback'
import { FormField } from '@/components/common/FormField'
import { Button } from '@/components/ui/button'
import { UPLOAD_ACCEPT, UPLOAD_MAX_LABEL } from '@/constants/video'
import { chooseVideoErrorMessage, useSetVideo, useUploadVideo } from '@/features/playback/hooks'
import { formatRemaining } from '@/utils/formatTime'
import { uploadProblem, videoLinkSchema } from '@/features/playback/schemas'

const WAYS = [
  { id: 'link', label: 'Paste a link', Icon: Link2 },
  { id: 'upload', label: 'Upload a file', Icon: Upload },
]

function LinkForm({ code, onChosen }) {
  const setVideo = useSetVideo(code, { onSuccess: onChosen })
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(videoLinkSchema), defaultValues: { url: '', title: '' } })

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={handleSubmit((values) => setVideo.mutate(values))}
    >
      <FormError>{setVideo.error && chooseVideoErrorMessage(setVideo.error)}</FormError>

      <FormField
        id="video-url"
        label="Video link"
        type="url"
        inputMode="url"
        autoComplete="off"
        placeholder="https://"
        hint="A direct link to a video file or stream (MP4, WebM, HLS), or a YouTube link."
        error={errors.url?.message}
        {...register('url')}
      />
      <FormField
        id="video-title"
        label="Title (optional)"
        hint="Left empty, the video's own title is used."
        autoComplete="off"
        error={errors.title?.message}
        {...register('title')}
      />

      <SubmitButton pending={setVideo.isPending} pendingLabel="Setting the video…">
        Watch this
      </SubmitButton>
    </form>
  )
}

function formatSize(bytes) {
  const megabytes = bytes / (1024 * 1024)
  return megabytes >= 1024 ? `${(megabytes / 1024).toFixed(1)} GB` : `${megabytes.toFixed(1)} MB`
}

function UploadForm({ code, onChosen }) {
  const upload = useUploadVideo(code, { onSuccess: onChosen })
  const [file, setFile] = useState(null)
  const [problem, setProblem] = useState(null)
  const input = useRef(null)
  const inputId = useId()
  const uploading = upload.isPending
  const percent = Math.round((upload.progress ?? 0) * 100)

  const pick = (picked) => {
    setFile(picked ?? null)
    setProblem(picked ? uploadProblem(picked) : null)
  }

  const submit = (event) => {
    event.preventDefault()
    if (!file) {
      setProblem('Choose a video file first.')
    } else if (!problem) {
      upload.mutate({ file })
    }
  }

  return (
    <form noValidate className="space-y-5" onSubmit={submit}>
      <FormError>{upload.error && chooseVideoErrorMessage(upload.error)}</FormError>

      <div className="space-y-2">
        <label htmlFor={inputId} className="text-sm font-medium">
          Video file
        </label>
        <input
          ref={input}
          id={inputId}
          type="file"
          accept={UPLOAD_ACCEPT}
          disabled={uploading}
          onChange={(event) => pick(event.target.files?.[0])}
          aria-invalid={problem ? true : undefined}
          aria-describedby={`${inputId}-help`}
          className="block w-full cursor-pointer rounded-lg border border-input bg-input/30 text-sm text-muted-foreground outline-none file:mr-3 file:cursor-pointer file:border-0 file:bg-secondary file:px-4 file:py-2.5 file:text-sm file:font-medium file:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-60"
        />
        <div id={`${inputId}-help`} className="text-sm">
          {problem ? (
            <p role="alert" className="text-destructive">
              {problem}
            </p>
          ) : file ? (
            <p className="flex items-center gap-2 text-muted-foreground">
              <FileVideo className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{file.name}</span>
              <span className="shrink-0">({formatSize(file.size)})</span>
            </p>
          ) : (
            <p className="text-muted-foreground">
              MP4, M4V, MOV, WebM, MKV or OGV, up to {UPLOAD_MAX_LABEL}. It is played exactly as
              uploaded, and deleted when the room closes or another video is chosen.
            </p>
          )}
        </div>
      </div>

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
              {percent < 100 ? `Uploading… ${percent}%` : 'Almost done: the server is saving it…'}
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

      <SubmitButton pending={uploading} pendingLabel="Uploading…">
        Upload and watch
      </SubmitButton>
    </form>
  )
}

/**
 * Lets someone choose what the room watches: a link, or a file to upload.
 * `onChosen` is called once the backend has accepted the video.
 */
export function ChooseVideo({ code, onChosen }) {
  const [way, setWay] = useState('link')

  return (
    <div>
      <div role="group" aria-label="How to add a video" className="grid grid-cols-2 gap-2">
        {WAYS.map(({ id, label, Icon }) => (
          <Button
            key={id}
            type="button"
            variant={way === id ? 'secondary' : 'ghost'}
            size="lg"
            aria-pressed={way === id}
            onClick={() => setWay(id)}
          >
            <Icon aria-hidden />
            {label}
          </Button>
        ))}
      </div>

      <div className="mt-5">
        {way === 'link' ? (
          <LinkForm code={code} onChosen={onChosen} />
        ) : (
          <UploadForm code={code} onChosen={onChosen} />
        )}
      </div>
    </div>
  )
}
