import { API_BASE_URL } from '@/constants/config'

/*
 * Where a music room's track plays from, as the backend describes it (track.source):
 *   { provider: 'UPLOAD',     url }              a file uploaded to the room; `url` is a path on the backend
 *   { provider: 'DIRECT_URL', url }              an audio file the browser can play itself
 *   { provider: 'YOUTUBE',    url, providerId }  YouTube (the IFrame Player API)
 *   { provider: 'YOUTUBE_MUSIC', url, providerId }  YouTube Music: the same video id, the same player
 *   { provider: 'SPOTIFY',    url, providerId }  Spotify's own embedded player
 *
 * Files are played as they are: the browser fetches the original bytes (with range requests), and
 * nothing re-encodes or processes the sound on the way.
 */

export const TRACK_PROVIDER = {
  upload: 'UPLOAD',
  directUrl: 'DIRECT_URL',
  youtube: 'YOUTUBE',
  youtubeMusic: 'YOUTUBE_MUSIC',
  spotify: 'SPOTIFY',
}

/** Which player plays a track. */
export const MUSIC_PLAYER_KIND = {
  /** The browser's own <audio> element: uploads and direct links. */
  audio: 'audio',
  /** YouTube's IFrame Player, shown (YouTube's rules: at least 200 by 200 pixels, never hidden). */
  youtube: 'youtube',
  /** Spotify's embedded player, shown. It has no volume of its own to set. */
  spotify: 'spotify',
}

/**
 * What a player needs to play a track: { kind, url | videoId | trackId, key, volumeControl }, or
 * { kind: null, key } for a track this app cannot play. `key` changes exactly when a different
 * recording must be loaded, so a player keyed by it starts afresh for the next song and stays put
 * for everything else. `volumeControl` is false for a player whose volume cannot be set from here.
 * Returns null without a track.
 */
export function resolveTrackSource(track) {
  const source = track?.source
  if (!source) {
    return null
  }
  switch (source.provider) {
    case TRACK_PROVIDER.upload: {
      // The backend hands out a path; the long random id inside it is the key to the file
      const url = `${API_BASE_URL}${source.url}`
      return {
        kind: MUSIC_PLAYER_KIND.audio,
        url,
        key: `${track.id}:upload:${url}`,
        volumeControl: true,
      }
    }
    case TRACK_PROVIDER.directUrl:
      return {
        kind: MUSIC_PLAYER_KIND.audio,
        url: source.url,
        key: `${track.id}:url:${source.url}`,
        volumeControl: true,
      }
    case TRACK_PROVIDER.youtube:
    case TRACK_PROVIDER.youtubeMusic:
      return {
        kind: MUSIC_PLAYER_KIND.youtube,
        videoId: source.providerId,
        key: `${track.id}:youtube:${source.providerId}`,
        volumeControl: true,
      }
    case TRACK_PROVIDER.spotify:
      return {
        kind: MUSIC_PLAYER_KIND.spotify,
        trackId: source.providerId,
        key: `${track.id}:spotify:${source.providerId}`,
        volumeControl: false,
      }
    default:
      return { kind: null, key: `${track.id}:${source.provider}` }
  }
}
