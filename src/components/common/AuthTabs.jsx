import { Link } from 'react-router'
import { withNext } from '@/features/authentication/redirect'
import { PATHS } from '@/routes/paths'

const WAYS = [
  { id: 'guest', label: 'As a guest', path: PATHS.guest },
  { id: 'login', label: 'Sign in', path: PATHS.login },
  { id: 'register', label: 'New account', path: PATHS.register },
]

/**
 * The three ways in, as tabs at the top of each one's page: links (each its own page), keeping
 * where the person was going (`next`).
 *
 * @param current 'guest', 'login' or 'register'
 */
export function AuthTabs({ current, next }) {
  return (
    <nav aria-label="Ways in" className="grid grid-cols-3 gap-1 rounded-full bg-white/[0.07] p-1">
      {WAYS.map((way) => {
        const here = way.id === current
        return (
          <Link
            key={way.id}
            to={withNext(way.path, next)}
            aria-current={here ? 'page' : undefined}
            className={`flex min-h-10 items-center justify-center rounded-full px-2 text-center text-sm font-semibold outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 ${
              here
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {way.label}
          </Link>
        )
      })}
    </nav>
  )
}
