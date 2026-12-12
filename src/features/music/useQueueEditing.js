import { useMutation, useQueryClient } from '@tanstack/react-query'
import { applyMusicState } from '@/features/music/musicCache'
import { musicApi } from '@/services/api/musicApi'

/**
 * Removing and moving songs in a music room's queue (see features/music/permissions.js for who
 * may). One change at a time: while one is on its way the queue's buttons wait, so this
 * listener's changes cannot cross each other. The answer is the room's new music, put in the
 * cached room at once (the broadcast that tells everyone else arrives too, and changes nothing more).
 *
 * Returns { remove(trackId), move(trackId, after), pending, error, dismiss() }.
 * `after`: the id of the song it goes after, or null for the top.
 * `error`: why the last change was refused, until the next one. A song that was removed already
 * (by a double click, or by someone else a moment before) is not an error: it is gone, as asked.
 */
export function useQueueEditing(code) {
  const queryClient = useQueryClient()
  const edit = useMutation({
    mutationFn: ({ trackId, after, remove }) =>
      remove
        ? musicApi.removeFromQueue(code, trackId)
        : musicApi.moveInQueue(code, trackId, after ?? null),
    onSuccess: (music) => applyMusicState(queryClient, code, music),
  })
  const alreadyGone = edit.error?.status === 404 && edit.variables?.remove

  return {
    remove: (trackId) => edit.mutate({ trackId, remove: true }),
    move: (trackId, after) => edit.mutate({ trackId, after }),
    pending: edit.isPending,
    error: edit.error && !alreadyGone ? edit.error.message : null,
    dismiss: () => edit.reset(),
  }
}
