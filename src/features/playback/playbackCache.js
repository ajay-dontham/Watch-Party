import { roomKeys } from '@/features/rooms/roomKeys'

/*
 * A room's playback state, as the backend sends it (see PlaybackState.java):
 *   { source?, playing, positionMs, playbackRate, updatedAt, updatedBy?, version, serverTime }
 * It lives inside the cached room as `room.playback`. `version` goes up by one on every change.
 */

export const playbackTopic = (code) => `/topic/rooms/${code}/playback`

/**
 * Puts a playback state into the cached room, unless the room already has that version or a
 * newer one. States can arrive twice (the answer to a request, and the broadcast of the same
 * change) or late (an old answer after a newer broadcast); neither may undo newer state.
 */
export function applyPlaybackState(queryClient, code, state) {
  queryClient.setQueryData(roomKeys.all(code), (room) => {
    if (!room || (room.playback?.version ?? -1) >= state.version) {
      return room
    }
    return { ...room, playback: state }
  })
}
