import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bufferedRanges, fire, setMedia, stubMediaMethods } from '@/test/fakeMediaElement'
import { createHtml5Player } from './html5Player'

const URL = 'https://cdn.example.com/film.mp4'

let media
let mount
let onChange

function setup() {
  const player = createHtml5Player(mount, { url: URL }, onChange)
  const video = mount.querySelector('video')
  return { player, video, last: () => onChange.mock.calls.at(-1)?.[0] }
}

/** The browser has read the file's header and can play. */
function loaded(video, { duration = 120 } = {}) {
  setMedia(video, { duration, paused: true, ended: false, buffered: bufferedRanges([0, 30]) })
  fire(video, 'loadedmetadata')
  fire(video, 'canplay')
}

beforeEach(() => {
  media = stubMediaMethods()
  mount = document.createElement('div')
  onChange = vi.fn()
})

describe('loading', () => {
  it('gives the browser the original address and lets it play the file as it is', () => {
    const { video } = setup()

    expect(video.src).toBe(URL)
    expect(video.playsInline).toBe(true)
    expect(mount.children).toHaveLength(1)
  })

  it('reports loading until the browser knows the video, then paused with its duration', () => {
    const { video, last } = setup()

    fire(video, 'progress')
    expect(last()).toMatchObject({ status: 'loading', duration: 0, error: null })

    loaded(video, { duration: 95.5 })
    expect(last()).toMatchObject({ status: 'paused', duration: 95.5, currentTime: 0, buffered: 30 })
  })

  it('reports a live stream as having no end', () => {
    const { video, last } = setup()

    loaded(video, { duration: Infinity })

    expect(last().duration).toBe(Infinity)
  })
})

describe('playback state', () => {
  it('follows play, buffering, pause and the end', () => {
    const { video, last } = setup()
    loaded(video)

    setMedia(video, { paused: false })
    fire(video, 'play')
    fire(video, 'playing')
    expect(last().status).toBe('playing')

    fire(video, 'waiting')
    expect(last().status).toBe('buffering')
    fire(video, 'playing')
    expect(last().status).toBe('playing')

    setMedia(video, { paused: true })
    fire(video, 'pause')
    expect(last().status).toBe('paused')

    setMedia(video, { ended: true })
    fire(video, 'ended')
    expect(last().status).toBe('ended')
  })

  it('reports the position, what is buffered around it, volume and speed', () => {
    const { video, last } = setup()
    loaded(video)

    video.currentTime = 65
    video.volume = 0.4
    video.muted = true
    video.playbackRate = 1.5
    setMedia(video, { buffered: bufferedRanges([0, 30], [60, 90]) })
    fire(video, 'timeupdate')

    expect(last()).toMatchObject({
      currentTime: 65,
      buffered: 90,
      volume: 0.4,
      muted: true,
      playbackRate: 1.5,
    })
  })

  it('shows a seek while playing as buffering until the picture is back', () => {
    const { video, last } = setup()
    loaded(video)
    setMedia(video, { paused: false })
    fire(video, 'playing')

    fire(video, 'seeking')
    expect(last().status).toBe('buffering')

    fire(video, 'seeked')
    expect(last().status).toBe('playing')
  })
})

describe('controls', () => {
  it('plays, and says so when the browser allowed it', async () => {
    const { player, video } = setup()
    loaded(video)

    await expect(player.play()).resolves.toBe(true)
    expect(media.play).toHaveBeenCalledTimes(1)
  })

  it('reports false, without throwing, when the browser refuses to start playback', async () => {
    media.play.mockRejectedValue(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }))
    const { player, video } = setup()
    loaded(video)

    await expect(player.play()).resolves.toBe(false)
  })

  it('reports null, not a refusal, when the request was only interrupted (a pause came first)', async () => {
    media.play.mockRejectedValue(Object.assign(new Error('interrupted'), { name: 'AbortError' }))
    const { player, video } = setup()
    loaded(video)

    await expect(player.play()).resolves.toBeNull()
  })

  it('pauses, seeks within the video, and changes volume and speed', () => {
    const { player, video } = setup()
    loaded(video, { duration: 120 })

    player.pause()
    expect(media.pause).toHaveBeenCalled()

    player.seek(42)
    expect(video.currentTime).toBe(42)
    expect(player.getCurrentTime()).toBe(42)
    expect(onChange.mock.calls.at(-1)[0].currentTime).toBe(42) // reported without waiting
    player.seek(500)
    expect(video.currentTime).toBe(120)
    player.seek(-5)
    expect(video.currentTime).toBe(0)

    player.setMuted(true)
    expect(video.muted).toBe(true)
    player.setVolume(0.3) // turning the volume up unmutes
    expect(video.volume).toBeCloseTo(0.3)
    expect(video.muted).toBe(false)
    player.setVolume(5)
    expect(video.volume).toBe(1)

    player.setPlaybackRate(2)
    expect(video.playbackRate).toBe(2)
  })
})

describe('errors', () => {
  it.each([
    [2, /stopped loading/],
    [3, /could not be decoded/],
    [4, /can't be played here/],
  ])('explains media error %i', (code, message) => {
    const { video, last } = setup()

    setMedia(video, { error: { code } })
    fire(video, 'error')

    expect(last().status).toBe('error')
    expect(last().error).toMatch(message)
  })

  it('does not treat a load that was simply abandoned as an error', () => {
    const { video } = setup()
    const before = onChange.mock.calls.length

    setMedia(video, { error: { code: 1 } })
    fire(video, 'error')

    expect(onChange.mock.calls).toHaveLength(before)
  })
})

describe('cleaning up', () => {
  it('stops the download, removes the element and goes quiet', () => {
    const { player, video } = setup()
    loaded(video)
    const before = onChange.mock.calls.length

    player.destroy()

    expect(media.pause).toHaveBeenCalled()
    expect(video.hasAttribute('src')).toBe(false)
    expect(media.load).toHaveBeenCalled() // drops the connection to the file
    expect(mount.children).toHaveLength(0)

    fire(video, 'timeupdate')
    expect(onChange.mock.calls).toHaveLength(before)
  })
})
