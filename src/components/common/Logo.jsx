import { Play } from 'lucide-react'
import { Link } from 'react-router'
import { PATHS } from '@/routes/paths'

/** The app's mark and name, linking to the home page. */
export function Logo() {
  return (
    <Link
      to={PATHS.home}
      className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex size-8 items-center justify-center rounded-lg bg-linear-to-br from-primary to-fuchsia-600 shadow-lg shadow-primary/30">
        <Play className="size-4 translate-x-px fill-white text-white" aria-hidden />
      </span>
      <span className="text-lg font-semibold tracking-tight">Watch Party</span>
    </Link>
  )
}
