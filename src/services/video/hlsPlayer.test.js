import { beforeEach, describe, expect, it, vi } from 'vitest'
import { stubMediaMethods } from '@/test/fakeMediaElement'
import { createHlsPlayer } from './hlsPlayer'

// A stand-in for hls.js: records what it is asked to do and lets a test raise its errors.
const hlsjs = vi.hoisted(() => ({ supported: true, instances: [] }))

vi.mock('hls.js', () => {
  class FakeHls {
    static isSupported = () => hlsjs.supported
    static Events = { ERROR: 'hlsError' }
    static ErrorTypes = { NETWORK_ERROR: 'networkError', MEDIA_ERROR: 'mediaError' }

    constructor(config) {
      this.config = config
      this.listeners = {}
      this.loadSource = vi.fn()
      this.attachMedia = vi.fn()
      this.recoverMediaError = vi.fn()
      this.destroy = vi.fn()
      hlsjs.instances.push(this)
    }
    on(event, listener) {
      this.listeners[event] = listener
    }
    raise(data) {
      this.listeners[FakeHls.Events.ERROR]?.(FakeHls.Events.ERROR, data)
    }
  }
  return { default: FakeHls }
})

const URL = 'https://streams.example.com/live/master.m3u8'

let mount
let onChange
const last = () => onChange.mock.calls.at(-1)?.[0]

/** Starts the player and waits until it has loaded hls.js and set itself up. */
async function start() {
  const player = createHlsPlayer(mount, { url: URL }, onChange)
  await vi.dynamicImportSettled()
  return { player, video: mount.querySelector('video'), hls: hlsjs.instances.at(-1) }
}

beforeEach(() => {
  stubMediaMethods()
  hlsjs.supported = true
  hlsjs.instances.length = 0
  mount = document.createElement('div')
  onChange = vi.fn()
})

describe('where hls.js is needed', () => {
  it('feeds the stream to the video element through hls.js', async () => {
    const { video, hls } = await start()

    expect(hls.loadSource).toHaveBeenCalledWith(URL)
    expect(hls.attachMedia).toHaveBeenCalledWith(video)
    expect(video.hasAttribute('src')).toBe(false)
  })

  it('does not hold the quality down to the size of the player on screen', async () => {
    const { hls } = await start()

    expect(hls.config).toMatchObject({ capLevelToPlayerSize: false, startLevel: -1 })
  })

  it('leaves errors that hls.js can retry alone', async () => {
    const { hls } = await start()

    hls.raise({ fatal: false, type: 'networkError' })

    expect(last()?.status).not.toBe('error')
  })

  it('explains a stream that cannot be loaded', async () => {
    const { hls } = await start()

    hls.raise({ fatal: true, type: 'networkError' })

    expect(last()).toMatchObject({ status: 'error' })
    expect(last().error).toMatch(/could not be loaded/)
    expect(hls.destroy).toHaveBeenCalled()
  })

  it('tries to recover once from a decoding problem before giving up', async () => {
    const { hls } = await start()

    hls.raise({ fatal: true, type: 'mediaError' })
    expect(hls.recoverMediaError).toHaveBeenCalledTimes(1)
    expect(last()?.status).not.toBe('error')

    hls.raise({ fatal: true, type: 'mediaError' })
    expect(hls.recoverMediaError).toHaveBeenCalledTimes(1)
    expect(last().error).toMatch(/format this browser cannot play/)
  })

  it('shuts hls.js down with the player', async () => {
    const { player, hls } = await start()

    player.destroy()

    expect(hls.destroy).toHaveBeenCalled()
    expect(mount.children).toHaveLength(0)
  })

  it('never sets hls.js up if the player is gone before it has loaded', async () => {
    const player = createHlsPlayer(mount, { url: URL }, onChange)
    player.destroy()
    await vi.dynamicImportSettled()

    expect(hlsjs.instances).toHaveLength(0)
  })
})

describe('where the browser plays HLS itself (Safari)', () => {
  it('hands the stream straight to the video element', async () => {
    hlsjs.supported = false
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe')

    const { video } = await start()

    expect(video.src).toBe(URL)
    expect(hlsjs.instances).toHaveLength(0)
  })
})

describe('where HLS cannot be played at all', () => {
  it('says so', async () => {
    hlsjs.supported = false
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('')

    await start()

    expect(last()).toMatchObject({
      status: 'error',
      error: 'This browser cannot play HLS streams.',
    })
  })
})
