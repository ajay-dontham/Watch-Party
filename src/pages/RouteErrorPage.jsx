import { TriangleAlert } from 'lucide-react'
import { useRouteError } from 'react-router'
import { MessagePage } from '@/components/common/MessagePage'
import { Button } from '@/components/ui/button'
import { PATHS } from '@/routes/paths'

// What browsers say when the code of a page that is downloaded on demand could not be fetched:
// the connection dropped, or a new version of the app replaced the files this tab knows about
const DOWNLOAD_FAILED =
  /dynamically imported module|importing a module script failed|module script|failed to fetch/i

/** Shown instead of a blank screen when a page crashes while rendering, or cannot be loaded. */
export function RouteErrorPage() {
  const error = useRouteError()
  const couldNotDownload = DOWNLOAD_FAILED.test(error?.message ?? '')

  if (import.meta.env.DEV) {
    console.error(error)
  }

  return (
    <main className="min-h-svh">
      <MessagePage
        Icon={TriangleAlert}
        title={couldNotDownload ? "This page didn't load" : 'Something went wrong'}
        actions={
          <>
            <Button size="lg" onClick={() => window.location.reload()}>
              Reload the page
            </Button>
            {/* A full page load on purpose: the app may be in a broken state */}
            <Button asChild variant="outline" size="lg">
              <a href={PATHS.home}>Back to home</a>
            </Button>
          </>
        }
      >
        {couldNotDownload
          ? 'Check your connection and reload. If the app was just updated, reloading gets you the new version.'
          : 'The page ran into an unexpected problem. Reloading usually fixes it.'}
      </MessagePage>
    </main>
  )
}
