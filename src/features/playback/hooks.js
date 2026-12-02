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

/**
 * Uploads a video file and makes it the room's video. On top of the mutation it returns
 * `progress` (0 to 1 while uploading, otherwise null) and `cancel()`.
 */
export function useUploadVideo(code, { onSuccess } = {}) {
  const queryClient = useQueryClient()
  const [progress, setProgress] = useState(null)
  const abort = useRef(null)

  const mutation = useMutation({
    mutationFn: ({ file, title }) => {
      abort.current = new AbortController()
      setProgress(0)
      return roomApi.uploadVideo(code, file, {
        title: title || undefined,
        signal: abort.current.signal,
        onProgress: setProgress,
      })
    },
    onSuccess: (state) => {
      applyPlaybackState(queryClient, code, state)
      onSuccess?.(state)
    },
    onSettled: () => setProgress(null),
  })

  return {
    ...mutation,
    // A cancelled upload is not a failure worth showing
    error: mutation.error && !isCancelled(mutation.error) ? mutation.error : null,
    progress,
    cancel: () => abort.current?.abort(),
  }
}
