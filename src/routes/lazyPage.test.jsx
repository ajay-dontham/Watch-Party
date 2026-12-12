import { act, render, screen } from '@testing-library/react'
import { Component, startTransition, Suspense } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { lazyPage, pageDownloads } from './lazyPage'

function Hello({ name = 'world' }) {
  return <p>Hello, {name}</p>
}

/** A download the test finishes itself. */
function download() {
  let finish
  let fail
  const promise = new Promise((resolve, reject) => {
    finish = () => resolve({ Hello })
    fail = (error) => reject(error)
  })
  return { load: vi.fn(() => promise), finish, fail }
}

class Catch extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) {
    return { error }
  }
  render() {
    return this.state.error ? <p>Failed: {this.state.error.message}</p> : this.props.children
  }
}

// Awaited: React's test mode only carries on with a component that suspended when it is
const show = (Page, props) =>
  act(async () => {
    render(
      <Catch>
        <Suspense fallback={<p>Loading…</p>}>
          <Page {...props} />
        </Suspense>
      </Catch>,
    )
  })

describe('lazyPage', () => {
  it('downloads nothing until the page is needed', () => {
    const { load } = download()

    lazyPage(load, 'Hello')

    expect(load).not.toHaveBeenCalled()
  })

  it('shows the fallback while the page downloads, then the page, with its props', async () => {
    const { load, finish } = download()
    const Page = lazyPage(load, 'Hello')

    await show(Page, { name: 'Gita' })
    expect(screen.getByText('Loading…')).toBeVisible()

    await act(async () => finish())
    expect(screen.getByText('Hello, Gita')).toBeVisible()
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('uses React’s use() the same way before and after the download, as React requires', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { load, finish } = download()
    const Page = lazyPage(load, 'Hello')
    const app = (children) => <Suspense fallback={<p>Loading…</p>}>{children}</Suspense>
    const { rerender } = render(app(<p>The page before</p>))

    // Going to the page is a transition, as a navigation is: React waits for the download
    // with the page before on screen, then renders the suspended page again in the same pass
    await act(async () => startTransition(() => rerender(app(<Page />))))
    expect(screen.getByText('The page before')).toBeVisible()
    await act(async () => finish())

    expect(screen.getByText('Hello, world')).toBeVisible()
    // React (in development) says so when a component that suspended in use() no longer calls it
    expect(errors.mock.calls.flat().map(String).join('\n')).not.toMatch(/did not call use\(\)/)
    errors.mockRestore()
  })

  it('renders at once when the page was downloaded ahead of time', async () => {
    const { load, finish } = download()
    const Page = lazyPage(load, 'Hello')
    finish()
    await Page.preload()

    render(
      <Suspense fallback={<p>Loading…</p>}>
        <Page />
      </Suspense>,
    )

    // Without waiting for anything
    expect(screen.getByText('Hello, world')).toBeVisible()
  })

  it('downloads once however often it is preloaded or shown', async () => {
    const { load, finish } = download()
    const Page = lazyPage(load, 'Hello')

    Page.preload()
    Page.preload()
    await show(Page)
    await act(async () => finish())
    await show(Page)

    expect(load).toHaveBeenCalledTimes(1)
  })

  it('hands a failed download to the error page', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {}) // React reports the caught error
    const { load, fail } = download()
    const Page = lazyPage(load, 'Hello')

    await show(Page)
    await act(async () => fail(new Error('Failed to fetch dynamically imported module')))

    expect(screen.getByText(/Failed to fetch dynamically imported module/)).toBeVisible()
  })

  it('shows the error, not a spinner forever, when every download fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    // Like a real failed import: each attempt is a new download that fails again
    const load = vi.fn(() => Promise.reject(new Error('Failed to fetch')))
    const Page = lazyPage(load, 'Hello')

    await show(Page)

    expect(screen.getByText('Failed: Failed to fetch')).toBeVisible()
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
    // React renders a failing component more than once; that must not start more downloads
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('says a page is awaited while somebody waits for it, not while it is fetched ahead', async () => {
    const ahead = download()
    lazyPage(ahead.load, 'Hello').preload()
    await act(async () => {})
    expect(pageDownloads.isAwaited()).toBe(false)

    const { load, finish } = download()
    const Page = lazyPage(load, 'Hello')
    const told = vi.fn()
    const stopListening = pageDownloads.subscribe(told)

    await show(Page)
    expect(pageDownloads.isAwaited()).toBe(true)
    expect(told).toHaveBeenCalled()

    await act(async () => finish())
    expect(pageDownloads.isAwaited()).toBe(false)
    stopListening()
  })

  it('a failed download is not awaited any more either', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { load, fail } = download()
    const Page = lazyPage(load, 'Hello')

    await show(Page)
    await act(async () => fail(new Error('offline')))

    expect(pageDownloads.isAwaited()).toBe(false)
  })

  it('downloads again when the page is gone to later', async () => {
    vi.useFakeTimers()
    try {
      const load = vi
        .fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce({ Hello })
      const Page = lazyPage(load, 'Hello')

      await expect(Page.preload()).rejects.toThrow('offline')
      await expect(Page.preload()).rejects.toThrow('offline') // still the same failure
      expect(load).toHaveBeenCalledTimes(1)

      vi.advanceTimersByTime(2_500)
      await Page.preload()

      expect(load).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
    // (rendering it now shows the page: covered by "renders at once" above)
  })
})
