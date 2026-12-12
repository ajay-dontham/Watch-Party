import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { applyMusicState } from '@/features/music/musicCache'
import { SPEED_WINDOW_MS, statsOf } from '@/features/playback/hooks'
import { isCancelled } from '@/services/api/client'
import { musicApi } from '@/services/api/musicApi'

/**
 * Uploads a song to the room's queue. On top of the mutation it returns `progress` (0 to 1 while
 * uploading, otherwise null), `stats` ({ loaded, total, speedBps, etaSeconds }) and `cancel()`,
 * like the video upload (features/playback/hooks.js), whose speed calculation it uses.
 *
 * The upload belongs to the form that started it: if the form goes away, the upload is cancelled
 * (the server deletes what arrived), so a song never appears in the queue without anyone seeing it.
 */
export function useUploadSong(code, { onSuccess } = {}) {
  const queryClient = useQueryClient()
  const [progress, setProgress] = useState(null)
  const [stats, setStats] = useState(null)
  const abort = useRef(null)
  const run = useRef(0)

  useEffect(() => () => abort.current?.abort(), [])

  const mutation = useMutation({
    mutationFn: ({ file, details }) => {
      abort.current?.abort()
      abort.current = new AbortController()
      const thisRun = (run.current += 1)
      const samples = []
      setProgress(0)
      setStats(null)
      return musicApi.uploadSong(code, file, {
        details,
        signal: abort.current.signal,
        onProgress: ({ loaded, total }) => {
          if (thisRun !== run.current) {
            return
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
    onSuccess: (music) => {
      applyMusicState(queryClient, code, music)
      onSuccess?.(music)
    },
    onSettled: () => {
      setProgress(null)
      setStats(null)
    },
  })

  return {
    ...mutation,
    error: mutation.error && !isCancelled(mutation.error) ? mutation.error : null,
    progress,
    stats,
    cancel: () => abort.current?.abort(),
  }
}
