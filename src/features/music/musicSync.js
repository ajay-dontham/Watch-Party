/*
 * Synchronized playback in a music room: what goes over the room's WebSocket (see
 * RoomMessagingController.java and API.md, section 4b). The server holds the room's music and
 * broadcasts the complete state on /topic/rooms/{code}/music after every change; every listener's
 * player follows it with the video rooms' engine (features/playback/playbackSync.js).
 *
 * Every command carries the `playbackVersion` it was made from, and the song it is about: a late
 * one cannot undo someone else's newer change, nor touch the song the room moved on to.
 */

/** play, pause, seek: { trackId, playing, positionMs, version } */
export const musicPlaybackDestination = (code) => `/app/rooms/${code}/music/playback`
/** another song of the queue, from its start: { trackId, playing?, version } */
export const musicTrackDestination = (code) => `/app/rooms/${code}/music/track`
/** this listener's player reached the end of the song: { trackId, positionMs } */
export const musicEndedDestination = (code) => `/app/rooms/${code}/music/ended`
/** this listener's player is (no longer) waiting for data: { buffering } */
export const musicBufferingDestination = (code) => `/app/rooms/${code}/music/buffering`
/** subscribing is answered once, on every (re)connection, with MUSIC_STATE_SYNC */
export const musicStateDestination = (code) => `/app/rooms/${code}/music`

export const MUSIC_EVENT = {
  queueUpdated: 'MUSIC_QUEUE_UPDATED',
  trackChanged: 'MUSIC_TRACK_CHANGED',
  play: 'MUSIC_PLAY',
  pause: 'MUSIC_PAUSE',
  seek: 'MUSIC_SEEK',
  stateSync: 'MUSIC_STATE_SYNC',
  buffering: 'MUSIC_BUFFERING',
}

/**
 * The room's music as the playback engine knows a room's state:
 * { source, playing, positionMs, playbackRate, updatedAt, updatedBy, version }.
 */
export function playbackOfMusic(music, trackId) {
  return {
    source: trackId,
    playing: Boolean(music.playing),
    positionMs: music.positionMs ?? 0,
    playbackRate: music.playbackRate || 1,
    updatedAt: music.updatedAt ?? 0,
    updatedBy: music.updatedBy ?? null,
    version: music.playbackVersion ?? 0,
  }
}

/** Who changed the playback last, for the line under the song: "you", a name, or null. */
export function lastChangedBy(music, participants, userId) {
  if (!music?.updatedBy) {
    return null
  }
  if (music.updatedBy === userId) {
    return 'you'
  }
  return participants?.find(({ id }) => id === music.updatedBy)?.displayName ?? null
}
