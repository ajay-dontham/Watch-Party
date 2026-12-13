import { Link } from 'react-router'
import { Logo } from '@/components/common/Logo'
import { HOME_SECTIONS, homeSectionPath, PATHS } from '@/routes/paths'

const FOOTER_LINKS = [
  { label: 'Watch or listen', to: homeSectionPath(HOME_SECTIONS.parties) },
  { label: 'How it works', to: homeSectionPath(HOME_SECTIONS.howItWorks) },
  { label: 'Join a party', to: PATHS.joinRoom },
  { label: 'Sign in', to: PATHS.login },
]

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div>
          <Logo />
          <p className="mt-3 max-w-sm text-sm text-muted-foreground">
            Watch videos and listen to music together, in sync. Play only content you have the right
            to share.
          </p>
        </div>

        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
          {FOOTER_LINKS.map(({ label, to }) => (
            <Link
              key={label}
              to={to}
              className="rounded-sm text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  )
}
