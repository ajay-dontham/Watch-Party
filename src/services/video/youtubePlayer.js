import { PLAYER_STATUS } from '@/services/video/playerState'

/*
 * Plays a YouTube video through YouTube's official IFrame Player API. The video stays inside
 * YouTube's own player, under YouTube's rules: quality is chosen by YouTube, and a video whose
 * owner has disabled embedding cannot be played here. Nothing is downloaded or re-served.
 */

const API_URL = 'https://www.youtube.com/iframe_api'
const POLL_MS = 250 // YouTube has no "time changed" event
const SEEK_SETTLE_MS = 2_000

// YT.PlayerState
const STATE = { ended: 0, playing: 1, paused: 2, buffering: 3 }

// https://developers.google.com/youtube/iframe_api_reference#onError
const ERROR_MESSAGES = {
  2: 'This YouTube link is not valid.',
  5: 'YouTube could not play this video in your browser.',
  100: 'This YouTube video was removed or is private.',
  101: 'The owner of this YouTube video does not allow it to be played on other sites.',
  150: 'The owner of this YouTube video does not allow it to be played on other sites.',
}
const LOAD_FAILED = 'YouTube could not be loaded. Check your connection and try again.'

let apiPromise = null

/** Loads YouTube's IFrame API once and resolves with the global `YT` object. */
export function loadYouTubeApi() {
  apiPromise ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) {
      resolve(window.YT)
      return
    }
    const previous = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previous?.()
      resolve(window.YT)
    }
    const script = document.createElement('script')
    script.src = API_URL
    script.async = true
    script.onerror = () => {
      apiPromise = null // allow another try later
      script.remove()
      reject(new Error('The YouTube player API could not be loaded'))
    }
    document.head.append(script)
  })
  return apiPromise
}

export function createYouTubePlayer(mount, { videoId }, onChange) {
  // YouTube replaces this element with its iframe
  const holder = document.createElement('div')
  holder.className = 'h-full w-full'
  mount.append(holder)

  let player = null
  let ready = false
  let youtubeState = null
  let error = null
  let destroyed = false
  let poll = null
  // Where the viewer just asked to go. YouTube keeps reporting the old position until the seek
  // has happened; until then (or for SEEK_SETTLE_MS at most) this is the position to report.
  let seekTarget = null

  function currentTime() {
    if (!ready) {
      return 0
    }
    const reported = player.getCurrentTime() || 0
    if (seekTarget) {
      const arrived = Math.abs(reported - seekTarget.seconds) < 1
      if (!arrived && Date.now() < seekTarget.until) {
        return seekTarget.seconds
      }
      seekTarget = null
    }
    return reported
  }

  function status() {
    if (error) return PLAYER_STATUS.error
    if (!ready) return PLAYER_STATUS.loading
    if (youtubeState === STATE.playing) return PLAYER_STATUS.playing
    if (youtubeState === STATE.buffering) return PLAYER_STATUS.buffering
    if (youtubeState === STATE.ended) return PLAYER_STATUS.ended
    return PLAYER_STATUS.paused // unstarted, cued or paused
  }

  function emit() {
    if (destroyed) {
      return
    }
    const duration = (ready && player.getDuration()) || 0
    onChange({
      status: status(),
      currentTime: currentTime(),
      duration,
      buffered: ready ? player.getVideoLoadedFraction() * duration : 0,
      volume: ready ? player.getVolume() / 100 : 1,
      muted: ready ? player.isMuted() : false,
      playbackRate: ready ? player.getPlaybackRate() : 1,
      error,
    })
  }

  function fail(message) {
    error = message
    emit()
  }

  loadYouTubeApi().then(
    (YT) => {
      if (destroyed) {
        return
      }
      player = new YT.Player(holder, {
        videoId,
        host: 'https://www.youtube-nocookie.com',
        width: '100%',
        height: '100%',
        playerVars: {
          // The app draws its own controls (below the video, never over YouTube's player)
          controls: 0,
          disablekb: 1,
          fs: 0,
          rel: 0,
          playsinline: 1,
          iv_load_policy: 3,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            ready = true
            poll = setInterval(emit, POLL_MS)
            emit()
          },
          onStateChange: (event) => {
            youtubeState = event.data
            emit()
          },
          onPlaybackRateChange: emit,
          onError: (event) => fail(ERROR_MESSAGES[event.data] ?? ERROR_MESSAGES[5]),
        },
      })
    },
    () => fail(LOAD_FAILED),
  )

  const whenReady = (action) => {
    if (ready && !destroyed) {
      action()
    }
  }

  return {
    async play() {
      whenReady(() => player.playVideo())
      return ready // YouTube does not say whether the browser allowed it; the state event will
    },
    pause() {
      whenReady(() => player.pauseVideo())
    },
    seek(seconds) {
      whenReady(() => {
        const target = Math.min(Math.max(seconds, 0), player.getDuration() || seconds)
        seekTarget = { seconds: target, until: Date.now() + SEEK_SETTLE_MS }
        player.seekTo(target, true)
        emit()
      })
    },
    setVolume(volume) {
      whenReady(() => {
        player.setVolume(Math.round(Math.min(Math.max(volume, 0), 1) * 100))
        if (volume > 0) {
          player.unMute()
        }
        emit()
      })
    },
    setMuted(muted) {
      whenReady(() => {
        if (muted) {
          player.mute()
        } else {
          player.unMute()
        }
        emit()
      })
    },
    setPlaybackRate(rate) {
      whenReady(() => player.setPlaybackRate(rate))
    },
    getCurrentTime() {
      return currentTime()
    },
    destroy() {
      destroyed = true
      clearInterval(poll)
      player?.destroy()
      mount.replaceChildren()
    },
  }
}
