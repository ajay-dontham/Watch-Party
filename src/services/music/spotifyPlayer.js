import { PLAYER_STATUS } from '@/services/video/playerState'

/*
 * Plays a Spotify track in Spotify's own embedded player, through Spotify's official iFrame API.
 * The song stays inside Spotify's player, under Spotify's rules: listeners signed in to Spotify in
 * that browser hear the whole song, everyone else Spotify's 30-second preview. Nothing is
 * downloaded or re-served, and no Spotify account is needed in this app.
 *
 * Measured with the real embed on 8 and 9 December 2026:
 *   - a track URI loads, play() / resume() / pause() / seek(seconds) work, also when started from a
 *     click on this page (the embed's frame allows autoplay);
 *   - `playback_update` arrives about once a second: { isPaused, isBuffering, duration, position } in ms;
 *   - at the end, position equals duration and isPaused stays false; resume() there does not start
 *     it again, so playing again from the end seeks to 0 first;
 *   - not signed in, duration is 29,713 ms: the preview;
 *   - starting can take Spotify several seconds (6 s measured in the app), and a pause() sent
 *     while it is still starting is ignored: it starts anyway. A pause asked for then is sent
 *     again once Spotify reports it is playing.
 * There is no volume, speed or "time now" in the API: the position between updates is worked out
 * from the last one.
 */

const API_URL = 'https://open.spotify.com/embed/iframe-api/v1'
const EMIT_MS = 250 // smooth progress between Spotify's updates
const END_MARGIN_MS = 300
const LOAD_FAILED = 'Spotify could not be loaded. Check your connection and try again.'

let apiPromise = null

/** Loads Spotify's iFrame API once and resolves with it. */
export function loadSpotifyApi() {
  apiPromise ??= new Promise((resolve, reject) => {
    if (window.SpotifyIframeApi) {
      resolve(window.SpotifyIframeApi)
      return
    }
    const previous = window.onSpotifyIframeApiReady
    window.onSpotifyIframeApiReady = (api) => {
      window.SpotifyIframeApi = api // the API calls this once; later players find it here
      previous?.(api)
      resolve(api)
    }
    const script = document.createElement('script')
    script.src = API_URL
    script.async = true
    script.onerror = () => {
      apiPromise = null // allow another try later
      script.remove()
      reject(new Error("Spotify's player API could not be loaded"))
    }
    document.head.append(script)
  })
  return apiPromise
}

/** For tests: forget a loaded API. */
export function resetSpotifyApi() {
  apiPromise = null
}

export function createSpotifyPlayer(mount, { trackId }, onChange) {
  // Spotify replaces this element with its iframe
  const holder = document.createElement('div')
  mount.append(holder)

  let controller = null
  let ready = false
  let started = false
  let pauseWanted = false
  let error = null
  let destroyed = false
  let ticker = null
  // Spotify's last report, and when it arrived (this device's clock)
  let last = { isPaused: true, isBuffering: false, duration: 0, position: 0, at: Date.now() }

  const moving = () => !last.isPaused && !last.isBuffering
  const atEnd = () => last.duration > 0 && last.position >= last.duration - END_MARGIN_MS

  function positionMs() {
    const elapsed = moving() && !atEnd() ? Date.now() - last.at : 0
    const position = last.position + elapsed
    return last.duration > 0 ? Math.min(position, last.duration) : position
  }

  function status() {
    if (error) return PLAYER_STATUS.error
    if (!ready) return PLAYER_STATUS.loading
    if (started && atEnd()) return PLAYER_STATUS.ended
    if (last.isPaused) return PLAYER_STATUS.paused
    return last.isBuffering ? PLAYER_STATUS.buffering : PLAYER_STATUS.playing
  }

  function emit() {
    if (destroyed) {
      return
    }
    onChange({
      status: status(),
      currentTime: positionMs() / 1000,
      duration: last.duration / 1000,
      buffered: 0, // Spotify does not say
      volume: 1, // Spotify's player has no volume to set: the device's own volume applies
      muted: false,
      playbackRate: 1,
      error,
    })
  }

  function setTicking(on) {
    if (on && !ticker) {
      ticker = setInterval(emit, EMIT_MS)
    } else if (!on && ticker) {
      clearInterval(ticker)
      ticker = null
    }
  }

  loadSpotifyApi().then(
    (api) => {
      if (destroyed) {
        return
      }
      // Spotify's own code: if it throws, the player says it could not load instead of loading forever
      try {
        createController(api)
      } catch {
        error = LOAD_FAILED
        emit()
      }
    },
    () => {
      error = LOAD_FAILED
      emit()
    },
  )

  function createController(api) {
    api.createController(
      holder,
      { uri: `spotify:track:${trackId}`, width: '100%', height: 152 },
      (created) => {
        if (destroyed) {
          created.destroy()
          return
        }
        controller = created
        controller.addListener('ready', () => {
          ready = true
          emit()
        })
        controller.addListener('playback_update', ({ data }) => {
          last = {
            isPaused: Boolean(data?.isPaused),
            isBuffering: Boolean(data?.isBuffering),
            duration: Number(data?.duration) || 0,
            position: Number(data?.position) || 0,
            at: Date.now(),
          }
          if (moving()) {
            started = true
          }
          if (last.isPaused) {
            pauseWanted = false
          } else if (pauseWanted) {
            controller.pause() // asked for while Spotify was still starting, and ignored then
          }
          setTicking(moving() && !atEnd())
          emit()
        })
      },
    )
  }

  const whenReady = (action) => {
    if (ready && controller && !destroyed) {
      action()
    }
  }

  return {
    async play() {
      pauseWanted = false
      whenReady(() => {
        if (atEnd()) {
          controller.seek(0)
        }
        if (started) {
          controller.resume()
        } else {
          controller.play()
        }
      })
      return ready // Spotify does not say whether the browser allowed it; its update will
    },
    pause() {
      whenReady(() => {
        pauseWanted = true
        controller.pause()
      })
    },
    seek(seconds) {
      whenReady(() => {
        // Spotify takes whole seconds
        const target = Math.max(Math.round(seconds), 0)
        controller.seek(target)
        last = { ...last, position: target * 1000, at: Date.now() }
        emit()
      })
    },
    setVolume() {},
    setMuted() {},
    setPlaybackRate() {},
    getCurrentTime() {
      return positionMs() / 1000
    },
    destroy() {
      destroyed = true
      setTicking(false)
      controller?.destroy()
      mount.replaceChildren()
    },
  }
}
