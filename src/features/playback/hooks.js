import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { UPLOAD_MAX_LABEL } from '@/constants/video'
import { applyPlaybackState } from '@/features/playback/playbackCache'
import { isCancelled } from '@/services/api/client'
import { roomApi } from '@/services/api/roomApi'

/** What to tell someone whose video could not be set. */
export function chooseVideoErrorMessage(error) {
  switch (error.status) {
    case 403:
      return 'Only the host can choose the video in this room.'
    case 404:
      return 'This watch party has ended.'
    case 413:
      return `That file is too large. The limit is ${UPLOAD_MAX_LABEL}.`
    default:
      // 400 (and others) carry the backend's own explanation, e.g. an unusable YouTube link
      return error.message
  }
}

/** Sets the room's video from a link. Everyone in the room gets it. */
export function useSetVideo(code, { onSuccess } = {}) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ url, title }) => roomApi.setVideo(code, { url, title: title || undefined }),
    onSuccess: (state) => {
      applyPlaybackState(queryClient, code, state)
      onSuccess?.(state)
    },
  })
}

// Speed is measured over the last few seconds: long enough to smooth out chunks finishing in
// bursts, short enough to follow a connection that gets faster or slower
export const SPEED_WINDOW_MS = 5_000
const MIN_SPEED_SPAN_MS = 1_000

/**
 * How much of a file has left the browser, how fast it is going, and how long is left.
 * Also used for songs uploaded to a music room.
 */
export function statsOf(samples, total) {
  const latest = samples.at(-1)
  const oldest = samples[0]
  const span = latest.at - oldest.at
  const speedBps =
    span >= MIN_SPEED_SPAN_MS ? Math.max(latest.loaded - oldest.loaded, 0) / (span / 1000) : 0
  const etaSeconds = speedBps > 0 ? Math.max(total - latest.loaded, 0) / speedBps : null
  return { loaded: latest.loaded, total, speedBps, etaSeconds }
}

/**
 * Uploads a video file and makes it the room's video. On top of the mutation it returns
 * `progress` (0 to 1 while uploading, otherwise null), `stats` ({ loaded, total, speedBps,
 * etaSeconds } while uploading) and `cancel()`.
 *
 * An upload belongs to the form that started it: when the form goes away (its dialog closed, or
 * someone else chose a video meanwhile), the upload is cancelled, so it cannot replace the room's
 * video later without anyone seeing it happen.
 */
export function useUploadVideo(code, { onSuccess } = {}) {
  const queryClient = useQueryClient()
  const [progress, setProgress] = useState(null)
  const [stats, setStats] = useState(null)
  const abort = useRef(null)
  const run = useRef(0) // which upload the progress callbacks belong to

  useEffect(() => () => abort.current?.abort(), [])

  const mutation = useMutation({
    mutationFn: ({ file, title }) => {
      abort.current?.abort() // an earlier attempt that is somehow still going
      abort.current = new AbortController()
      const thisRun = (run.current += 1)
      const samples = []
      setProgress(0)
      setStats(null)
      return roomApi.uploadVideo(code, file, {
        title: title || undefined,
        signal: abort.current.signal,
        onProgress: ({ loaded, total }) => {
          if (thisRun !== run.current) {
            return // a late callback of an upload that was replaced
          }
          const now = Date.now()
          samples.push({ at: now, loaded })
          while (samples.length > 2 && now - samples[1].at >= SPEED_WINDOW_MS) {
            samples.shift()
          }
          setProgress(total ? loaded / total : 0)
          setStats(statsOf(samples, total))
        },
      })
    },
    onSuccess: (state) => {
      applyPlaybackState(queryClient, code, state)
      onSuccess?.(state)
    },
    onSettled: () => {
      setProgress(null)
      setStats(null)
    },
  })

  return {
    ...mutation,
    // A cancelled upload is not a failure worth showing
    error: mutation.error && !isCancelled(mutation.error) ? mutation.error : null,
    progress,
    stats,
    cancel: () => abort.current?.abort(),
  }
}
