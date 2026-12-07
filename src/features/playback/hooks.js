import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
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

/** How much of a file has arrived, how fast it is going, and how much is left. */
function speedOf(samples, total) {
  const [previous, latest] = samples.slice(-2)
  const seconds = Math.max((latest.at - previous.at) / 1000, 0.001)
  const speedBps = (latest.loaded - previous.loaded) / seconds
  const etaSeconds = speedBps > 0 ? Math.max((total - latest.loaded) / speedBps, 0) : null
  return { loaded: latest.loaded, total, speedBps, etaSeconds }
}

/**
 * Uploads a video file and makes it the room's video. On top of the mutation it returns
 * `progress` (0 to 1 while uploading, otherwise null) and `cancel()`.
 */
export function useUploadVideo(code, { onSuccess } = {}) {
  const queryClient = useQueryClient()
  const [progress, setProgress] = useState(null)
  const [stats, setStats] = useState(null) // { loaded, total, speedBps, etaSeconds } while uploading
  const abort = useRef(null)
  const samples = useRef([]) // { at, loaded }: bytes arrived, when

  const mutation = useMutation({
    mutationFn: ({ file, title }) => {
      abort.current = new AbortController()
      setProgress(0)
      samples.current = []
      return roomApi.uploadVideo(code, file, {
        title: title || undefined,
        signal: abort.current.signal,
        onProgress: (fraction) => {
          setProgress(fraction)
          const total = file.size
          const loaded = Math.round(fraction * total)
          const now = Date.now()
          const history = samples.current
          history.push({ at: now, loaded })
          if (history.length > 2) {
            history.shift() // only the last two samples are needed to measure the speed
          }
          setStats(
            history.length === 2
              ? speedOf(history, total)
              : { loaded, total, speedBps: 0, etaSeconds: null },
          )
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
