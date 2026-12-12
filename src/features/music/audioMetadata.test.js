import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { probeAudio } from './audioMetadata'

// The browser's decoder stands in here: a test says what the <audio> element found.

let element

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:song')
  URL.revokeObjectURL = vi.fn()
  const create = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation((tag) => {
    const created = create(tag)
    if (tag === 'audio') {
      element = created
    }
    return created
  })
})

afterEach(() => {
  vi.useRealTimers()
})

const file = new File([new Uint8Array(10)], 'song.flac')

describe('probing a song', () => {
  it('takes its length from the browser’s decoder, and lets the file go again', async () => {
    const probing = probeAudio(file)
    Object.defineProperty(element, 'duration', { value: 243.51, configurable: true })
    element.dispatchEvent(new Event('loadedmetadata'))

    expect(await probing).toEqual({ durationMs: 243_510, playable: true })
    expect(element.preload).toBe('metadata') // only the start is read
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:song')
  })

  it('says when this browser cannot play the file', async () => {
    const probing = probeAudio(file)
    element.dispatchEvent(new Event('error'))

    expect(await probing).toEqual({ durationMs: null, playable: false })
  })

  it('gives up after a while without an answer', async () => {
    vi.useFakeTimers()
    const probing = probeAudio(file)
    vi.advanceTimersByTime(10_000)

    expect(await probing).toEqual({ durationMs: null, playable: null })
  })
})
