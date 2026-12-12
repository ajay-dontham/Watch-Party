/*
 * A music room's music, as the room's details carry it (`room.music`):
 *
 *   {
 *     queue: [track],            in playing order
 *     currentTrackId,            the track the room is on; null before the first song
 *     playing, positionMs, playbackRate, updatedAt, updatedBy,
 *     playbackVersion,           goes up with every play, pause, seek or change of track
 *     queueVersion,              goes up with every change to the queue
 *   }
 *
 *   track: {
 *     id, title, artist?, album?, artworkUrl?, durationMs?,
 *     source: { provider, url, providerId? }        see services/music/musicSources.js
 *     addedBy, addedByName, addedAt
 *   }
 *
 * The backend keeps this state and every client follows it (the same model as a video room's
 * playback). A room whose details have no `music` yet has an empty queue.
 */

export const EMPTY_MUSIC = Object.freeze({
  queue: Object.freeze([]),
  currentTrackId: null,
  playing: false,
  positionMs: 0,
  playbackRate: 1,
  playbackVersion: 0,
  queueVersion: 0,
})

/** The room's music, or an empty queue. */
export function musicOf(room) {
  return room?.music ?? EMPTY_MUSIC
}

/** Where `trackId` is in the queue: -1 when it is not there. */
export function indexOfTrack(music, trackId) {
  return trackId ? music.queue.findIndex((track) => track.id === trackId) : -1
}

/** A track's line of credits: "Artist · Album", whatever of it is known. */
export function creditsOf(track) {
  return [track?.artist, track?.album].filter(Boolean).join(' · ')
}

/**
 * A colour for a track (a hue, 0 to 359) that stays the same for that song: the room's light and
 * the cover drawn for a track without artwork take it.
 */
export function trackHue(track) {
  // By what the song is, so the same song has the same colour wherever it was added from
  const text =
    track?.title || track?.artist ? `${track.title ?? ''}|${track.artist ?? ''}` : (track?.id ?? '')
  let hash = 0
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0
  }
  return Math.abs(hash) % 360
}

const PROVIDER_LABELS = {
  UPLOAD: 'Uploaded file',
  DIRECT_URL: 'Audio link',
  YOUTUBE: 'YouTube',
  YOUTUBE_MUSIC: 'YouTube Music',
  SPOTIFY: 'Spotify',
}

/** Where a track comes from, in words. */
export function providerLabel(track) {
  return PROVIDER_LABELS[track?.source?.provider] ?? 'Link'
}
