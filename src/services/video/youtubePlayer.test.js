import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createYouTubePlayer } from './youtubePlayer'

// A stand-in for YouTube's IFrame API (window.YT): records how the player is created and
// controlled, and lets a test play YouTube's part (ready, state changes, errors).
const players = []

class FakeYouTubePlayer {
  constructor(element, options) {
    this.element = element
    this.options = options
    this.time = 0
    this.volume = 100
    this.muted = false
    this.rate = 1
    this.playVideo = vi.fn()
    this.pauseVideo = vi.fn()
    this.seekTo = vi.fn((seconds) => (this.time = seconds))
    this.setVolume = vi.fn((volume) => (this.volume = volume))
    this.mute = vi.fn(() => (this.muted = true))
    this.unMute = vi.fn(() => (this.muted = false))
    this.setPlaybackRate = vi.fn((rate) => (this.rate = rate))
    this.destroy = vi.fn()
    players.push(this)
  }
  getCurrentTime = () => this.time
  getDuration = () => 200
  getVideoLoadedFraction = () => 0.25
  getVolume = () => this.volume
  isMuted = () => this.muted
  getPlaybackRate = () => this.rate

  // ---- YouTube's part ----
  ready() {
    this.options.events.onReady()
  }
  state(code) {
    this.options.events.onStateChange({ data: code })
  }
  fail(code) {
    this.options.events.onError({ data: code })
  }
}

let mount
let onChange
const last = () => onChange.mock.calls.at(-1)?.[0]

async function start() {
  const player = createYouTubePlayer(mount, { videoId: 'dQw4w9WgXcQ' }, onChange)
  await Promise.resolve() // the API is already loaded; let the player be created
  await Promise.resolve()
  return { player, youtube: players.at(-1) }
}

beforeEach(() => {
  players.length = 0
  window.YT = { Player: FakeYouTubePlayer }
  mount = document.createElement('div')
  onChange = vi.fn()
})

afterEach(() => {
  vi.useRealTimers()
  delete window.YT
})

describe('creating the player', () => {
  it("uses YouTube's own player for the video, without YouTube's controls", async () => {
    const { youtube } = await start()

    expect(youtube.options.videoId).toBe('dQw4w9WgXcQ')
    expect(youtube.options.host).toBe('https://www.youtube-nocookie.com')
    expect(youtube.options.playerVars).toMatchObject({
      controls: 0,
      playsinline: 1,
      origin: window.location.origin,
    })
    expect(mount.contains(youtube.element)).toBe(true)
  })

  it('is loading until YouTube says it is ready', async () => {
    const { youtube } = await start()
    expect(last()).toBeUndefined()

    youtube.ready()

    expect(last()).toMatchObject({
      status: 'paused',
      duration: 200,
      buffered: 50,
      volume: 1,
      muted: false,
      error: null,
    })
  })
})

describe('playback state', () => {
  it("follows YouTube's state changes", async () => {
    const { youtube } = await start()
    youtube.ready()

    youtube.state(3)
    expect(last().status).toBe('buffering')
    youtube.state(1)
    expect(last().status).toBe('playing')
    youtube.state(2)
    expect(last().status).toBe('paused')
    youtube.state(0)
    expect(last().status).toBe('ended')
    youtube.state(5) // cued
    expect(last().status).toBe('paused')
  })

  it('keeps reporting the position, which YouTube has no event for', async () => {
    vi.useFakeTimers()
    const { youtube } = await start()
    youtube.ready()
    youtube.state(1)

    youtube.time = 12.5
    vi.advanceTimersByTime(300)

    expect(last().currentTime).toBe(12.5)
  })
})

describe('controls', () => {
  it('do nothing before the player is ready', async () => {
    const { player, youtube } = await start()

    await expect(player.play()).resolves.toBe(false)
    player.pause()
    player.seek(10)

    expect(youtube.playVideo).not.toHaveBeenCalled()
    expect(youtube.pauseVideo).not.toHaveBeenCalled()
    expect(youtube.seekTo).not.toHaveBeenCalled()
  })

  it("drive YouTube's player once it is ready", async () => {
    const { player, youtube } = await start()
    youtube.ready()

    await expect(player.play()).resolves.toBe(true)
    expect(youtube.playVideo).toHaveBeenCalled()

    player.pause()
    expect(youtube.pauseVideo).toHaveBeenCalled()

    player.seek(42)
    expect(youtube.seekTo).toHaveBeenCalledWith(42, true)
    expect(player.getCurrentTime()).toBe(42)

    player.setMuted(true)
    expect(last().muted).toBe(true)
    player.setVolume(0.3) // YouTube's volume is 0 to 100; turning it up unmutes
    expect(youtube.setVolume).toHaveBeenCalledWith(30)
    expect(last()).toMatchObject({ volume: 0.3, muted: false })

    player.setPlaybackRate(1.5)
    expect(youtube.setPlaybackRate).toHaveBeenCalledWith(1.5)
  })
})

describe('seeking', () => {
  it('reports the new position at once, while YouTube still reports the old one', async () => {
    vi.useFakeTimers()
    const { player, youtube } = await start()
    youtube.ready()
    youtube.time = 10
    youtube.seekTo.mockImplementation(() => {}) // YouTube has not moved yet

    player.seek(120)

    expect(last().currentTime).toBe(120)
    expect(player.getCurrentTime()).toBe(120)
    vi.advanceTimersByTime(500)
    expect(last().currentTime).toBe(120) // not back to 10 and forward again

    youtube.time = 120.4 // the seek has happened
    vi.advanceTimersByTime(300)
    expect(last().currentTime).toBe(120.4)
    youtube.time = 125 // and playback carries on from there
    vi.advanceTimersByTime(300)
    expect(last().currentTime).toBe(125)
  })

  it('goes back to what YouTube reports if the seek never happens', async () => {
    vi.useFakeTimers()
    const { player, youtube } = await start()
    youtube.ready()
    youtube.time = 10
    youtube.seekTo.mockImplementation(() => {})

    player.seek(120)
    vi.advanceTimersByTime(2_500)

    expect(last().currentTime).toBe(10)
  })

  it('stays within the video', async () => {
    const { player, youtube } = await start()
    youtube.ready()

    player.seek(999)
    expect(youtube.seekTo).toHaveBeenLastCalledWith(200, true)
    player.seek(-5)
    expect(youtube.seekTo).toHaveBeenLastCalledWith(0, true)
  })
})

describe('errors', () => {
  it.each([
    [2, 'This YouTube link is not valid.'],
    [100, 'This YouTube video was removed or is private.'],
    [101, 'The owner of this YouTube video does not allow it to be played on other sites.'],
    [150, 'The owner of this YouTube video does not allow it to be played on other sites.'],
  ])('explains YouTube error %i', async (code, message) => {
    const { youtube } = await start()
    youtube.ready()

    youtube.fail(code)

    expect(last()).toMatchObject({ status: 'error', error: message })
  })
})

describe('cleaning up', () => {
  it("destroys YouTube's player, empties the mount and stops reporting", async () => {
    vi.useFakeTimers()
    const { player, youtube } = await start()
    youtube.ready()
    const before = onChange.mock.calls.length

    player.destroy()
    vi.advanceTimersByTime(1_000)

    expect(youtube.destroy).toHaveBeenCalled()
    expect(mount.children).toHaveLength(0)
    expect(onChange.mock.calls).toHaveLength(before)
  })

  it('never creates a player if it is gone before YouTube has loaded', async () => {
    const player = createYouTubePlayer(mount, { videoId: 'dQw4w9WgXcQ' }, onChange)
    player.destroy()
    await Promise.resolve()
    await Promise.resolve()

    expect(players).toHaveLength(0)
  })
})
