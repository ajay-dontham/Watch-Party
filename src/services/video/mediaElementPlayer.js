import { PLAYER_STATUS } from '@/services/video/playerState'

/*
 * A player built on the browser's <video> element. Shared by plain files (html5Player) and HLS
 * streams (hlsPlayer), which differ only in how the element gets its data. Music rooms use the
 * same player with an <audio> element instead (see services/music/audioPlayer.js).
 *
 * The element plays whatever the source provides, untouched: its resolution, frame rate and audio.
 */

const EVENTS = [
  'loadedmetadata',
  'durationchange',
  'canplay',
  'play',
  'playing',
  'pause',
  'waiting',
  'seeking',
  'seeked',
  'timeupdate',
  'progress',
  'ended',
  'volumechange',
  'ratechange',
]

// MediaError.code -> what to tell the viewer, or the listener
const MEDIA_ERROR_MESSAGES = {
  video: {
    2: 'The video stopped loading. Check your connection; the link may also have expired.',
    3: 'This video could not be decoded. The file may be damaged, or use a format this browser cannot play.',
    4: "This video can't be played here. The link may be wrong, private or expired, or the format is one this browser does not support.",
  },
  audio: {
    2: 'The song stopped loading. Check your connection; the link may also have expired.',
    3: 'This song could not be decoded. The file may be damaged, or use a format this browser cannot play.',
    4: "This song can't be played here. The link may be wrong, private or expired, or the format is one this browser does not support.",
  },
}
const MEDIA_ERROR_ABORTED = 1

function bufferedUntil(video) {
  const { buffered, currentTime } = video
  // The range that contains the current position: that is what the seek bar should show as loaded
  for (let i = 0; i < buffered.length; i += 1) {
    if (buffered.start(i) <= currentTime + 0.25 && currentTime <= buffered.end(i)) {
      return buffered.end(i)
    }
  }
  return 0
}

/**
 * @param attachSource (video, fail) => cleanup. Gives the element its data. `fail(message)`
 *                     reports a problem that the element itself cannot report.
 * @param element      'video' (default) or 'audio': which media element to play with. Either
 *                     plays the source's bytes as they are; an <audio> element shows nothing.
 */
export function createMediaElementPlayer(
  mount,
  onChange,
  attachSource,
  { element = 'video' } = {},
) {
  const video = document.createElement(element === 'audio' ? 'audio' : 'video')
  const messages = MEDIA_ERROR_MESSAGES[element === 'audio' ? 'audio' : 'video']
  video.playsInline = true
  video.preload = 'auto'
  if (element !== 'audio') {
    video.className = 'h-full w-full bg-black object-contain'
  }
  mount.append(video)

  let hasMetadata = false
  let waiting = false
  let error = null
  let destroyed = false

  function status() {
    if (error) return PLAYER_STATUS.error
    if (!hasMetadata) return PLAYER_STATUS.loading
    if (video.ended) return PLAYER_STATUS.ended
    if (video.paused) return PLAYER_STATUS.paused
    return waiting ? PLAYER_STATUS.buffering : PLAYER_STATUS.playing
  }

  function emit() {
    if (destroyed) {
      return
    }
    onChange({
      status: status(),
      currentTime: video.currentTime || 0,
      // NaN until known; Infinity for live streams
      duration: Number.isNaN(video.duration) ? 0 : video.duration,
      buffered: bufferedUntil(video),
      volume: video.volume,
      muted: video.muted,
      playbackRate: video.playbackRate,
      error,
    })
  }

  function fail(message) {
    error = message
    emit()
  }

  function onEvent(event) {
    switch (event.type) {
      case 'loadedmetadata':
        hasMetadata = true
        break
      case 'waiting':
      case 'seeking':
        waiting = true
        break
      case 'playing':
      case 'canplay':
      case 'seeked':
        waiting = false
        break
      default:
        break
    }
    emit()
  }

  function onError() {
    const code = video.error?.code
    if (code && code !== MEDIA_ERROR_ABORTED) {
      fail(messages[code] ?? messages[4])
    }
  }

  EVENTS.forEach((type) => video.addEventListener(type, onEvent))
  video.addEventListener('error', onError)
  const detachSource = attachSource(video, fail)

  return {
    async play() {
      try {
        await video.play()
        return true
      } catch (error) {
        // NotAllowedError: the browser's autoplay rule (playback must start from a click or key
        // press). Anything else, such as AbortError (a pause or a new source came first), only
        // means this request was interrupted: null, which is not a refusal
        return error?.name === 'NotAllowedError' ? false : null
      }
    },
    pause() {
      video.pause()
    },
    seek(seconds) {
      const end = Number.isFinite(video.duration) ? video.duration : seconds
      video.currentTime = Math.min(Math.max(seconds, 0), end)
      emit() // the element already reports the new position; its events come a moment later
    },
    setVolume(volume) {
      video.volume = Math.min(Math.max(volume, 0), 1)
      if (volume > 0) {
        video.muted = false
      }
    },
    setMuted(muted) {
      video.muted = muted
    },
    setPlaybackRate(rate) {
      video.playbackRate = rate
    },
    getCurrentTime() {
      return video.currentTime || 0
    },
    destroy() {
      destroyed = true
      EVENTS.forEach((type) => video.removeEventListener(type, onEvent))
      video.removeEventListener('error', onError)
      detachSource?.()
      // Stop downloading: a removed element would otherwise keep its connection open
      video.pause()
      video.removeAttribute('src')
      video.load()
      video.remove()
    },
  }
}
