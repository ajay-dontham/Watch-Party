import { createMediaElementPlayer } from '@/services/video/mediaElementPlayer'

/** Plays a video file the browser understands (mp4, webm...), from a link or from an upload. */
export function createHtml5Player(mount, { url }, onChange) {
  return createMediaElementPlayer(mount, onChange, (video) => {
    video.src = url
    return undefined
  })
}
