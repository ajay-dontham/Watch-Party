import { useEffect, useState } from 'react'

/**
 * Whole seconds left until `endsAt` (a local time in milliseconds), updated every second.
 * Never negative.
 */
export function useCountdown(endsAt) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1_000)
    return () => clearInterval(tick)
  }, [endsAt])

  return Math.max(0, Math.ceil((endsAt - now) / 1_000))
}
