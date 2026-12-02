import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Loading YouTube's IFrame API (the script that defines window.YT). It is loaded at most once
// per page, so each test starts from a fresh copy of the module.

const API = 'https://www.youtube.com/iframe_api'
const scripts = () => [...document.head.querySelectorAll(`script[src="${API}"]`)]

let youtube

beforeEach(async () => {
  vi.resetModules()
  delete window.YT
  delete window.onYouTubeIframeAPIReady
  youtube = await import('./youtubePlayer')
})

afterEach(() => {
  scripts().forEach((script) => script.remove())
  delete window.YT
  delete window.onYouTubeIframeAPIReady
})

/** YouTube's script has run: it defines YT and calls the page's callback. */
function youtubeArrives() {
  window.YT = { Player: vi.fn() }
  window.onYouTubeIframeAPIReady()
}

describe('loadYouTubeApi', () => {
  it("adds YouTube's script to the page and resolves once YouTube says it is ready", async () => {
    const loading = youtube.loadYouTubeApi()

    expect(scripts()).toHaveLength(1)
    expect(scripts()[0].async).toBe(true)

    youtubeArrives()
    await expect(loading).resolves.toBe(window.YT)
  })

  it('loads the script once, however many players ask for it', async () => {
    const first = youtube.loadYouTubeApi()
    const second = youtube.loadYouTubeApi()

    expect(scripts()).toHaveLength(1)
    youtubeArrives()
    expect(await first).toBe(await second)
  })

  it('adds nothing when YouTube is already on the page', async () => {
    window.YT = { Player: vi.fn() }

    await expect(youtube.loadYouTubeApi()).resolves.toBe(window.YT)
    expect(scripts()).toHaveLength(0)
  })

  it('still calls a ready callback that something else on the page had set', () => {
    const someoneElses = vi.fn()
    window.onYouTubeIframeAPIReady = someoneElses

    youtube.loadYouTubeApi()
    youtubeArrives()

    expect(someoneElses).toHaveBeenCalledTimes(1)
  })

  it('fails when the script cannot be loaded, and tries again next time', async () => {
    const loading = youtube.loadYouTubeApi()
    scripts()[0].onerror()

    await expect(loading).rejects.toThrow('The YouTube player API could not be loaded')
    expect(scripts()).toHaveLength(0)

    youtube.loadYouTubeApi()
    expect(scripts()).toHaveLength(1)
  })
})

describe('a YouTube player when YouTube cannot be reached', () => {
  it('says so instead of loading forever', async () => {
    const onChange = vi.fn()
    youtube.createYouTubePlayer(document.createElement('div'), { videoId: 'dQw4w9WgXcQ' }, onChange)

    scripts()[0].onerror()
    await vi.waitFor(() => expect(onChange).toHaveBeenCalled())

    expect(onChange.mock.calls.at(-1)[0]).toMatchObject({
      status: 'error',
      error: 'YouTube could not be loaded. Check your connection and try again.',
    })
  })
})
