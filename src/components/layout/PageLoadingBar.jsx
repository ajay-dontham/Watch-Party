import { useSyncExternalStore } from 'react'
import { pageDownloads } from '@/routes/lazyPage'

/**
 * A slim bar along the top of the window while the page somebody went to is still downloading
 * (the page they came from stays on screen meanwhile). It fades in after a moment, so a quick
 * download does not flash it; for people who ask for reduced motion it is a still bar.
 */
export function PageLoadingBar() {
  const awaited = useSyncExternalStore(
    pageDownloads.subscribe,
    pageDownloads.isAwaited,
    () => false,
  )
  if (!awaited) {
    return null
  }
  return (
    <div
      role="progressbar"
      aria-label="Loading the page"
      className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden motion-safe:animate-in motion-safe:fade-in motion-safe:delay-150 motion-safe:duration-300 motion-safe:fill-mode-both"
    >
      <div className="h-full w-1/3 bg-linear-to-r from-violet-400 via-fuchsia-400 to-cyan-300 motion-safe:animate-progress motion-reduce:w-full motion-reduce:opacity-70" />
    </div>
  )
}
