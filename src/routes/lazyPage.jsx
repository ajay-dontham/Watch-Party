import { use } from 'react'

// After a failed download, how long the failure stands before another attempt is made
const RETRY_AFTER_MS = 2_000

/*
 * The downloads somebody is waiting for: a page they went to whose code is still on its way.
 * Going to another page keeps the current one on screen until the next is ready (React does that
 * for a navigation), so without this nothing would show that anything is happening.
 * Downloads made ahead of time (preload) are not waited for, and do not count.
 */
const awaited = new Set()
const listeners = new Set()

function notify() {
  listeners.forEach((listener) => listener())
}

function awaiting(download) {
  if (awaited.has(download)) {
    return
  }
  awaited.add(download)
  // Not while React renders the page that asked: other components are told just after
  queueMicrotask(notify)
  const done = () => {
    awaited.delete(download)
    notify()
  }
  download.then(done, done)
}

/** Whether a page somebody went to is still downloading, for a loading indicator. */
export const pageDownloads = {
  subscribe(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  isAwaited: () => awaited.size > 0,
}

/**
 * A page whose code is downloaded when it is first needed instead of with the app.
 *
 * @param load        () => import('@/pages/SomePage')
 * @param exportName  the component's name in that module
 *
 * The returned component suspends while the code is on its way (the layout shows a spinner, or,
 * during a navigation, the page that was there stays and `pageDownloads` says it is awaited),
 * and renders at once when it is already there. `Page.preload()` fetches the code ahead of time
 * and resolves when it is ready.
 *
 * If the download fails, rendering throws and the router's error page takes over. The failure
 * stands for a moment: React renders a failing component again right away to see whether the
 * error persists, and a fresh download on each of those renders would mean a spinner forever
 * instead of an error page. Going to the page again later starts a new download.
 */
export function lazyPage(load, exportName) {
  let Loaded = null
  let loading = null
  let failedAt = null
  // Whether the page has ever had to wait for its code
  let waited = false

  function preload() {
    if (failedAt !== null && Date.now() - failedAt >= RETRY_AFTER_MS) {
      loading = null
      failedAt = null
    }
    if (!loading) {
      // How it ended is also written on the promise, where React's use() reads it: a page whose
      // code is already there then renders at once, never suspending for a promise that settled
      const download = load().then(
        (module) => {
          Loaded = module[exportName]
          download.status = 'fulfilled'
        },
        (error) => {
          failedAt = Date.now()
          download.status = 'rejected'
          download.reason = error
          throw error
        },
      )
      loading = download
    }
    return loading
  }

  /**
   * The download to wait for in use(), or null. Once the page has had to wait for its code, it is
   * given on every render, because React requires a component that suspended in use() to call it
   * again when it renders after the download. A page downloaded ahead of time never calls use():
   * it is not waiting for anything (and in tests, act() flushes such renders at once).
   */
  function downloadToWaitFor() {
    if (!Loaded) {
      waited = true
      const download = preload()
      awaiting(download)
      return download
    }
    return waited ? loading : null
  }

  function Page(props) {
    const download = downloadToWaitFor()
    if (download) {
      use(download)
    }
    return <Loaded {...props} />
  }
  Page.displayName = `Lazy(${exportName})`
  Page.preload = preload
  return Page
}
