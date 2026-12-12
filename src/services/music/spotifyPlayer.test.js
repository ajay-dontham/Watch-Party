import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSpotifyPlayer, resetSpotifyApi } from './spotifyPlayer'

// Spotify's iFrame API stands in here, behaving as the real one was measured to.

let controller

function fakeApi() {
  return {
    createController: vi.fn((element, options, callback) => {
      const listeners = {}
      controller = {
        element,
        options,
        addListener: (name, listener) => {
          listeners[name] = listener
        },
        fire: (name, data) => listeners[name]?.({ data }),
        play: vi.fn(),
        resume: vi.fn(),
        pause: vi.fn(),
        seek: vi.fn(),
        destroy: vi.fn(),
      }
      callback(controller)
    }),
  }
}

const update = (data) => ({
  isPaused: false,
  isBuffering: false,
  duration: 29_713,
  position: 0,
  playingURI: 'spotify:track:4cOdK2wGLETKBW3PvgPWqT',
  ...data,
})

let mount
let states
let player

/** Starts a player and waits for the API to hand over its controller. */
async function start() {
  player = createSpotifyPlayer(mount, { trackId: '4cOdK2wGLETKBW3PvgPWqT' }, (state) =>
    states.push(state),
  )
  await vi.waitFor(() => expect(controller).toBeDefined())
  return player
}

const lastState = () => states.at(-1)

beforeEach(() => {
  resetSpotifyApi()
  controller = undefined
  window.SpotifyIframeApi = fakeApi()
  mount = document.createElement('div')
  states = []
})

afterEach(() => {
  player?.destroy()
  delete window.SpotifyIframeApi
  vi.useRealTimers()
})

describe('the Spotify player', () => {
  it('loads the track in the compact embed, and is ready when Spotify says so', async () => {
    await start()

    expect(controller.options).toEqual({
      uri: 'spotify:track:4cOdK2wGLETKBW3PvgPWqT',
      width: '100%',
      height: 152,
    })
    expect(mount.contains(controller.element)).toBe(true)

    controller.fire('ready')
    expect(lastState()).toMatchObject({ status: 'paused', currentTime: 0, error: null })
  })

  it('follows Spotify’s updates: buffering, playing, paused', async () => {
    await start()
    controller.fire('ready')

    controller.fire('playback_update', update({ isBuffering: true }))
    expect(lastState()).toMatchObject({ status: 'buffering', duration: 29.713 })

    controller.fire('playback_update', update({ position: 4_000 }))
    expect(lastState()).toMatchObject({ status: 'playing' })
    // Playing: worked out from the update and the time since, a millisecond or so on a busy machine
    expect(lastState().currentTime).toBeCloseTo(4, 1)

    controller.fire('playback_update', update({ isPaused: true, position: 6_500 }))
    expect(lastState()).toMatchObject({ status: 'paused', currentTime: 6.5 })
  })

  it('works out where the song is between Spotify’s updates, which come once a second', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout'] })
    await start()
    controller.fire('ready')
    controller.fire('playback_update', update({ position: 10_000 }))

    vi.advanceTimersByTime(750)

    expect(player.getCurrentTime()).toBeCloseTo(10.75, 2)
    expect(lastState().currentTime).toBeCloseTo(10.75, 2) // emitted on its own, for the progress bar
  })

  it('knows the song ended, although Spotify still says it is not paused there', async () => {
    await start()
    controller.fire('ready')
    controller.fire('playback_update', update({ position: 28_000 }))
    controller.fire('playback_update', update({ position: 29_713 }))

    expect(lastState().status).toBe('ended')
    expect(player.getCurrentTime()).toBeCloseTo(29.713, 3)
  })

  it('starts with play(), carries on with resume(), and plays again from the start at the end', async () => {
    await start()
    controller.fire('ready')

    await player.play()
    expect(controller.play).toHaveBeenCalledTimes(1)

    controller.fire('playback_update', update({ position: 1_000 }))
    controller.fire('playback_update', update({ isPaused: true, position: 2_000 }))
    await player.play()
    expect(controller.resume).toHaveBeenCalledTimes(1)

    controller.fire('playback_update', update({ position: 29_713 }))
    await player.play()
    expect(controller.seek).toHaveBeenLastCalledWith(0)
    expect(controller.resume).toHaveBeenCalledTimes(2)
  })

  it('pauses again a song that Spotify started anyway after a pause sent while it was starting', async () => {
    await start()
    controller.fire('ready')
    await player.play()
    controller.fire('playback_update', update({ isBuffering: true, duration: 0 }))

    player.pause() // Spotify is still starting: it ignores this
    expect(controller.pause).toHaveBeenCalledTimes(1)
    controller.fire('playback_update', update({ position: 0 })) // ...and starts anyway

    expect(controller.pause).toHaveBeenCalledTimes(2)
    controller.fire('playback_update', update({ isPaused: true, position: 300 }))
    controller.fire('playback_update', update({ position: 400 })) // played again later, from elsewhere
    expect(controller.pause).toHaveBeenCalledTimes(2) // the wish to pause was met: not repeated
  })

  it('pauses, and seeks in whole seconds as Spotify takes them', async () => {
    await start()
    controller.fire('ready')

    player.pause()
    player.seek(12.6)

    expect(controller.pause).toHaveBeenCalled()
    expect(controller.seek).toHaveBeenCalledWith(13)
    expect(lastState().currentTime).toBe(13)
  })

  it('does nothing before it is ready, and has no volume or speed to set', async () => {
    await start()

    expect(await player.play()).toBe(false)
    player.seek(5)
    player.setVolume(0.2)
    player.setMuted(true)
    player.setPlaybackRate(1.1)

    expect(controller.play).not.toHaveBeenCalled()
    expect(controller.seek).not.toHaveBeenCalled()
  })

  it('cleans up after itself', async () => {
    await start()
    controller.fire('ready')

    player.destroy()

    expect(controller.destroy).toHaveBeenCalled()
    expect(mount.childElementCount).toBe(0)
    const count = states.length
    controller.fire('playback_update', update({ position: 3_000 }))
    expect(states).toHaveLength(count) // nothing after the end
    player = null
  })

  it('says so when Spotify’s player cannot be loaded', async () => {
    delete window.SpotifyIframeApi
    player = createSpotifyPlayer(mount, { trackId: '4cOdK2wGLETKBW3PvgPWqT' }, (state) =>
      states.push(state),
    )
    const script = document.head.querySelector('script[src*="open.spotify.com"]')
    script.dispatchEvent(new Event('error'))

    await vi.waitFor(() => expect(lastState()?.status).toBe('error'))
    expect(lastState().error).toBe(
      'Spotify could not be loaded. Check your connection and try again.',
    )
  })

  it('says so, instead of loading forever, when Spotify’s own code fails to make its player', async () => {
    window.SpotifyIframeApi = {
      createController: vi.fn(() => {
        throw new Error('Spotify changed something')
      }),
    }
    player = createSpotifyPlayer(mount, { trackId: '4cOdK2wGLETKBW3PvgPWqT' }, (state) =>
      states.push(state),
    )

    await vi.waitFor(() => expect(lastState()?.status).toBe('error'))
    expect(lastState().error).toBe(
      'Spotify could not be loaded. Check your connection and try again.',
    )
  })
})
