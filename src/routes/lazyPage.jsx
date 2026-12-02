import { use } from 'react'

// After a failed download, how long the failure stands before another attempt is made
const RETRY_AFTER_MS = 2_000

/**
 * A page whose code is downloaded when it is first needed instead of with the app.
 *
 * @param load        () => import('@/pages/SomePage')
 * @param exportName  the component's name in that module
 *
 * The returned component suspends while the code is on its way (the layout shows a spinner),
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

  function preload() {
    if (failedAt !== null && Date.now() - failedAt >= RETRY_AFTER_MS) {
      loading = null
      failedAt = null
    }
    loading ??= load().then(
      (module) => {
        Loaded = module[exportName]
      },
      (error) => {
        failedAt = Date.now()
        throw error
      },
    )
    return loading
  }

  function Page(props) {
    if (!Loaded) {
      use(preload())
    }
    return <Loaded {...props} />
  }
  Page.displayName = `Lazy(${exportName})`
  Page.preload = preload
  return Page
}
