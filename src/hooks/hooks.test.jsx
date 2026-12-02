import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '@/services/api/queryClient'
import { useFullscreen } from './useFullscreen'
import { usePageTitle } from './usePageTitle'

describe('useFullscreen', () => {
  const element = document.createElement('div')
  const ref = { current: element }

  /** What the browser reports as the element that fills the screen. */
  function browserShows(fullscreenElement) {
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      value: fullscreenElement,
    })
    act(() => {
      document.dispatchEvent(new Event('fullscreenchange'))
    })
  }

  function supported(isSupported = true) {
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: isSupported })
  }

  afterEach(() => {
    delete document.fullscreenElement
    delete document.fullscreenEnabled
    delete document.exitFullscreen
    delete element.requestFullscreen
  })

  it('says whether the browser can do it at all (an iPhone cannot)', () => {
    supported(false)
    expect(renderHook(() => useFullscreen(ref)).result.current.isSupported).toBe(false)

    supported(true)
    expect(renderHook(() => useFullscreen(ref)).result.current.isSupported).toBe(true)
  })

  it('asks the browser to fill the screen with the element', () => {
    supported()
    element.requestFullscreen = vi.fn().mockResolvedValue()
    const { result } = renderHook(() => useFullscreen(ref))

    result.current.toggle()

    expect(element.requestFullscreen).toHaveBeenCalledTimes(1)
  })

  it('follows what the browser actually does, however it came about (Esc included)', () => {
    supported()
    const { result } = renderHook(() => useFullscreen(ref))
    expect(result.current.isFullscreen).toBe(false)

    browserShows(element)
    expect(result.current.isFullscreen).toBe(true)

    browserShows(null) // the viewer pressed Esc
    expect(result.current.isFullscreen).toBe(false)
  })

  it('is not full screen when another element is', () => {
    supported()
    const { result } = renderHook(() => useFullscreen(ref))

    browserShows(document.createElement('video'))

    expect(result.current.isFullscreen).toBe(false)
  })

  it('leaves full screen when toggled again', () => {
    supported()
    document.exitFullscreen = vi.fn().mockResolvedValue()
    const { result } = renderHook(() => useFullscreen(ref))
    browserShows(element)

    result.current.toggle()

    expect(document.exitFullscreen).toHaveBeenCalledTimes(1)
  })

  it('does nothing, quietly, when the browser refuses', async () => {
    supported()
    element.requestFullscreen = vi.fn().mockRejectedValue(new TypeError('not allowed'))
    const { result } = renderHook(() => useFullscreen(ref))

    expect(() => result.current.toggle()).not.toThrow()
    await Promise.resolve() // no unhandled rejection either
    expect(result.current.isFullscreen).toBe(false)
  })

  it('stops listening when it is no longer used', () => {
    supported()
    const { result, unmount } = renderHook(() => useFullscreen(ref))

    unmount()
    browserShows(element)

    expect(result.current.isFullscreen).toBe(false)
  })
})

describe('usePageTitle', () => {
  it('names the tab after the page and the site', () => {
    renderHook(() => usePageTitle('Sign in'))

    expect(document.title).toBe('Sign in · Watch Party')
  })

  it('is just the name of the site for a page without a title', () => {
    renderHook(() => usePageTitle(undefined))

    expect(document.title).toBe('Watch Party')
  })

  it('follows a title that changes, and leaves the name of the site behind', () => {
    const { rerender, unmount } = renderHook(({ title }) => usePageTitle(title), {
      initialProps: { title: 'Movie night' },
    })

    rerender({ title: 'Film club' })
    expect(document.title).toBe('Film club · Watch Party')

    unmount()
    expect(document.title).toBe('Watch Party')
  })
})

describe('when a request is tried again', () => {
  const retry = createQueryClient().getDefaultOptions().queries.retry

  it.each([
    [0, 'the server could not be reached'],
    [500, 'the server failed'],
    [503, 'the server was unavailable'],
  ])('status %i (%s): twice more', (status) => {
    expect(retry(0, { status })).toBe(true)
    expect(retry(1, { status })).toBe(true)
    expect(retry(2, { status })).toBe(false)
  })

  it.each([400, 401, 403, 404, 409, 413])('status %i: never, the answer is final', (status) => {
    expect(retry(0, { status })).toBe(false)
  })

  it('never for something that is not an answer from the backend at all', () => {
    expect(retry(0, new Error('a bug'))).toBe(false)
    expect(retry(0, undefined)).toBe(false)
  })

  it('never for a change (sending it twice could do it twice)', () => {
    expect(createQueryClient().getDefaultOptions().mutations.retry).toBe(false)
  })
})
