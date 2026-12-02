import { LogOut } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { useAuth, useSignOut } from '@/features/authentication/hooks'
import { PATHS } from '@/routes/paths'

/**
 * The right-hand side of the header: sign-in buttons, or who is signed in and a way to sign out.
 * `onNavigate` lets the mobile menu close itself when something is chosen.
 */
export function AccountMenu({ onNavigate, stacked = false }) {
  const { isRestoring, isSignedIn, user } = useAuth()
  const signOut = useSignOut()
  const navigate = useNavigate()
  const location = useLocation()

  if (isRestoring) {
    // Reserve the space so the header does not jump once the session is known
    return <div className="h-9 w-40" aria-hidden />
  }

  if (!isSignedIn) {
    return (
      <div className={stacked ? 'grid grid-cols-2 gap-2' : 'flex items-center gap-2'}>
        <Button asChild variant={stacked ? 'outline' : 'ghost'} size="lg">
          <Link to={PATHS.login} onClick={onNavigate}>
            Sign in
          </Link>
        </Button>
        <Button asChild size="lg">
          <Link to={PATHS.register} onClick={onNavigate}>
            Create account
          </Link>
        </Button>
      </div>
    )
  }

  const handleSignOut = async () => {
    onNavigate?.()
    // Leave any signed-in-only page first, and make sure it is really gone from the screen
    // (flushSync) before the session ends: otherwise its guard would react to the sign-out
    // and redirect to a sign-in page instead
    if (location.pathname !== PATHS.home) {
      await navigate(PATHS.home, { flushSync: true })
    }
    signOut.mutate()
  }

  return (
    <div
      className={stacked ? 'flex items-center justify-between gap-3' : 'flex items-center gap-3'}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/20 text-sm font-semibold text-brand uppercase"
        >
          {user.displayName.charAt(0)}
        </span>
        <span className="min-w-0 text-sm leading-tight">
          <span className="block max-w-40 truncate font-medium">{user.displayName}</span>
          <span className="block text-xs text-muted-foreground">
            {user.guest ? 'Guest' : 'Signed in'}
          </span>
        </span>
      </div>

      {user.guest && (
        <Button asChild variant="ghost" size="lg">
          <Link to={PATHS.login} onClick={onNavigate}>
            Sign in
          </Link>
        </Button>
      )}
      <Button variant="outline" size="lg" onClick={handleSignOut} disabled={signOut.isPending}>
        <LogOut aria-hidden />
        Sign out
      </Button>
    </div>
  )
}
