import { MUSIC_PLAYER_KIND } from '@/services/music/musicSources'
import { createSpotifyPlayer } from '@/services/music/spotifyPlayer'
import { createMediaElementPlayer } from '@/services/video/mediaElementPlayer'
import { createYouTubePlayer } from '@/services/video/youtubePlayer'

/**
 * Plays an audio file (an upload or a direct link) with an <audio> element: the original file,
 * fetched by the browser in ranges, with nothing processing the sound in between.
 */
export function createAudioPlayer(mount, { url }, onChange) {
  return createMediaElementPlayer(
    mount,
    onChange,
    (audio) => {
      audio.src = url
      return undefined
    },
    { element: 'audio' },
  )
}

const FACTORIES = {
  [MUSIC_PLAYER_KIND.audio]: createAudioPlayer,
  // The video rooms' YouTube player, as it is: YouTube and YouTube Music share video ids
  [MUSIC_PLAYER_KIND.youtube]: createYouTubePlayer,
  [MUSIC_PLAYER_KIND.spotify]: createSpotifyPlayer,
}

/**
 * Starts the right player for a track (from resolveTrackSource) inside `mount`. Every player
 * follows the contract in services/video/playerState.js, so music rooms reuse what video rooms
 * built on it. Supporting another provider means adding a factory here and a case in
 * resolveTrackSource().
 */
export function createMusicPlayer(mount, source, onChange) {
  return FACTORIES[source.kind](mount, source, onChange)
}

export function canPlay(source) {
  return Boolean(source && FACTORIES[source.kind])
}
