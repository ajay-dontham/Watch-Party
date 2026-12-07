import { LoaderCircle } from 'lucide-react'
import { useServerStore } from '@/stores/serverStore'

/**
 * Says why nothing seems to happen while the backend wakes up (see services/api/serverWake.js).
 * The live region is always there, so screen readers announce the text when it appears.
 */
export function ServerWakeNotice() {
  const waking = useServerStore((state) => state.waking)

  return (
    <div aria-live="polite" className="sticky top-16 z-30">
      {waking && (
        <div className="border-b border-warning/40 bg-warning/10 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl items-start gap-3 px-4 py-3 text-sm sm:px-6">
            <LoaderCircle
              className="mt-0.5 size-4 shrink-0 animate-spin text-warning"
              aria-hidden
            />
            <p>
              <span className="font-medium">Connecting to the server…</span> It may be starting up
              after a quiet spell, which can take a minute or two. What you asked for goes through
              as soon as it answers.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
