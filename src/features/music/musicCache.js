import { roomKeys } from '@/features/rooms/roomKeys'

/*
 * A music room's music arrives three ways: in the room's details (`room.music`, when the room is
 * entered or caught up after a reconnect), as the answer to subscribing to /app/rooms/{code}/music
 * on every (re)connection (MUSIC_STATE_SYNC), and on /topic/rooms/{code}/music after every change:
 *   { type, roomCode, actorId, timestamp, music }      a change to the queue: the complete state
 *   { type, roomCode, actorId, timestamp, playback }   a play, pause, seek or change of song: the
 *                                                      playback without the queue (see musicSync.js)
 * `queueVersion` and `playbackVersion` only ever go up. (MUSIC_BUFFERING, about one listener's
 * player, carries neither.)
 */

export const musicTopic = (code) => `/topic/rooms/${code}/music`

/** Whether `next` is newer than `current`: no older in either version, and newer in one. */
export function isNewerMusic(current, next) {
  if (!next) {
    return false
  }
  if (!current) {
    return true
  }
  const queue = (next.queueVersion ?? 0) - (current.queueVersion ?? 0)
  const playback = (next.playbackVersion ?? 0) - (current.playbackVersion ?? 0)
  return queue >= 0 && playback >= 0 && queue + playback > 0
}

/**
 * Puts a music state into the cached room, unless the room already has that state or a newer one
 * (a broadcast and the answer to the same change both arrive; an old answer can come late).
 */
export function applyMusicState(queryClient, code, music) {
  queryClient.setQueryData(roomKeys.all(code), (room) =>
    room && isNewerMusic(room.music, music) ? { ...room, music } : room,
  )
}

/**
 * Puts a playback (from a play, pause, seek or change of song) into the cached room's music, which
 * keeps its queue, unless it already has that playback or a newer one.
 *
 * Returns true when the playback goes with a newer queue than the cached one: a change to the queue
 * was missed (a message lost on the way), and the room should be asked for again.
 */
export function applyMusicPlayback(queryClient, code, playback) {
  let missedQueue = false
  queryClient.setQueryData(roomKeys.all(code), (room) => {
    const music = room?.music
    if (!music) {
      missedQueue = Boolean(room)
      return room
    }
    missedQueue = (playback.queueVersion ?? 0) > (music.queueVersion ?? 0)
    if ((playback.playbackVersion ?? 0) <= (music.playbackVersion ?? 0)) {
      return room
    }
    // Everything but the queue's version, which stays the cached queue's own
    return { ...room, music: { ...music, ...playback, queueVersion: music.queueVersion } }
  })
  return missedQueue
}
