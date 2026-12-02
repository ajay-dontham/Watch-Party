import { createMediaElementPlayer } from '@/services/video/mediaElementPlayer'

const NATIVE_HLS_TYPE = 'application/vnd.apple.mpegurl'

const MESSAGES = {
  network:
    'This stream could not be loaded. It may be offline, or its server may not allow playback from other sites.',
  media: 'This stream uses a format this browser cannot play.',
  unsupported: 'This browser cannot play HLS streams.',
  library: 'The stream player could not be loaded. Check your connection and try again.',
}

/**
 * Plays an HLS stream (.m3u8). Safari plays HLS by itself; elsewhere hls.js feeds the <video>
 * element. hls.js is only downloaded when a stream is actually played.
 *
 * Quality: the stream's own variants are used as they are. hls.js picks the best one the
 * connection can sustain and is told not to cap it at the size of the player on screen.
 */
export function createHlsPlayer(mount, { url }, onChange) {
  return createMediaElementPlayer(mount, onChange, (video, fail) => {
    let hls = null
    let cancelled = false
    let triedMediaRecovery = false

    import('hls.js').then(
      ({ default: Hls }) => {
        if (cancelled) {
          return
        }
        if (Hls.isSupported()) {
          hls = new Hls({ capLevelToPlayerSize: false, startLevel: -1 })
          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (!data.fatal) {
              return // hls.js retries by itself
            }
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !triedMediaRecovery) {
              triedMediaRecovery = true
              hls.recoverMediaError()
              return
            }
            fail(data.type === Hls.ErrorTypes.MEDIA_ERROR ? MESSAGES.media : MESSAGES.network)
            hls.destroy()
          })
          hls.loadSource(url)
          hls.attachMedia(video)
        } else if (video.canPlayType(NATIVE_HLS_TYPE)) {
          video.src = url
        } else {
          fail(MESSAGES.unsupported)
        }
      },
      () => {
        if (!cancelled) {
          fail(MESSAGES.library)
        }
      },
    )

    return () => {
      cancelled = true
      hls?.destroy()
    }
  })
}
