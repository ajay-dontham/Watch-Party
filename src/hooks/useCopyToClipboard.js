import { useCallback, useEffect, useRef, useState } from 'react'

const FEEDBACK_MS = 2_000

/**
 * Copies text to the clipboard and reports the outcome for a moment, so a button can say "Copied".
 * Returns { copy, status } where status is 'idle', 'copied' or 'failed'.
 */
export function useCopyToClipboard() {
  const [status, setStatus] = useState('idle')
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = useCallback(async (text) => {
    try {
      await navigator.clipboard.writeText(text)
      setStatus('copied')
    } catch {
      // No permission, or not a secure page: the person can still select and copy by hand
      setStatus('failed')
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setStatus('idle'), FEEDBACK_MS)
  }, [])

  return { copy, status }
}
