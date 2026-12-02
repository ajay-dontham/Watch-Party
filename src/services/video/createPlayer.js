import { createHlsPlayer } from '@/services/video/hlsPlayer'
import { createHtml5Player } from '@/services/video/html5Player'
import { PLAYER_KIND } from '@/services/video/sources'
import { createYouTubePlayer } from '@/services/video/youtubePlayer'

const FACTORIES = {
  [PLAYER_KIND.html5]: createHtml5Player,
  [PLAYER_KIND.hls]: createHlsPlayer,
  [PLAYER_KIND.youtube]: createYouTubePlayer,
}

/**
 * Starts the right player for a source inside `mount` and returns its controller.
 * See playerState.js for the contract. Supporting another kind of source means adding a factory
 * here and a case in resolveSource(); nothing else in the app needs to change.
 */
export function createPlayer(mount, source, onChange) {
  return FACTORIES[source.kind](mount, source, onChange)
}
