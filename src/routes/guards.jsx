import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router'
import { PageSpinner } from '@/components/common/PageSpinner'
import { useAuth } from '@/features/authentication/hooks'
import { nextPathFrom, withNext } from '@/features/authentication/redirect'
import { PATHS } from '@/routes/paths'

/**
 * Pages only for people who are signed in, as a guest or with an account.
 * Anyone else goes to the quickest way in (guest entry, which also links to sign in)
 * and comes back to the page they asked for afterwards.
 */
export function ProtectedRoute() {
  const { isSignedIn, isRestoring } = useAuth()
  const location = useLocation()

  if (isRestoring) {
    return <PageSpinner label="Checking your session…" />
  }
  if (!isSignedIn) {
    return <Navigate to={withNext(PATHS.guest, location.pathname + location.search)} replace />
  }
  return <Outlet />
}

/**
 * Sign-in pages. Someone who is already signed in is sent on to where they were going.
 * With `allowGuests`, a guest may stay: that is how a guest signs in or creates an account.
 */
export function SignedOutRoute({ allowGuests = false }) {
  const { isSignedIn, isRestoring, user } = useAuth()
  const [searchParams] = useSearchParams()

  if (isRestoring) {
    return <PageSpinner label="Checking your session…" />
  }
  if (isSignedIn && !(allowGuests && user.guest)) {
    return <Navigate to={nextPathFrom(searchParams)} replace />
  }
  return <Outlet />
}
