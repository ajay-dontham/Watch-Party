import { useCallback, useEffect, useState } from 'react'

/**
 * Fullscreen for one element. Returns { isFullscreen, isSupported, toggle }.
 * `ref` is a React ref to the element that should fill the screen.
 */
export function useFullscreen(ref) {
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    const update = () => setIsFullscreen(document.fullscreenElement === ref.current)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [ref])

  const toggle = useCallback(() => {
    const request =
      document.fullscreenElement === ref.current
        ? document.exitFullscreen()
        : ref.current?.requestFullscreen()
    // Refused (not from a click, or not allowed in this context): nothing to do
    request?.catch(() => {})
  }, [ref])

  return { isFullscreen, isSupported: Boolean(document.fullscreenEnabled), toggle }
}
