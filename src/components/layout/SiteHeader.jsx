import { Menu, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Logo } from '@/components/common/Logo'
import { AccountMenu } from '@/components/layout/AccountMenu'
import { Button } from '@/components/ui/button'
import { HOME_SECTIONS, homeSectionPath, PATHS } from '@/routes/paths'

const NAV_LINKS = [
  { label: 'Watch or listen', to: homeSectionPath(HOME_SECTIONS.parties) },
  { label: 'How it works', to: homeSectionPath(HOME_SECTIONS.howItWorks) },
  { label: 'Join a party', to: PATHS.joinRoom },
]

const navLinkClass =
  'rounded-md px-3 py-2 text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50'

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false)
  const closeMenu = () => setMenuOpen(false)

  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Logo />

        {/* The full menu with a signed-in name needs about 900px; narrower screens (a tablet
            upright) get the menu button instead of links squeezed onto several lines */}
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map(({ label, to }) => (
            <Link key={label} to={to} className={navLinkClass}>
              {label}
            </Link>
          ))}
        </nav>

        <div className="hidden lg:block">
          <AccountMenu />
        </div>

        <Button
          className="lg:hidden"
          variant="ghost"
          size="icon-lg"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X aria-hidden /> : <Menu aria-hidden />}
        </Button>
      </div>

      {menuOpen && (
        <div id="mobile-menu" className="border-t px-4 pt-2 pb-4 lg:hidden">
          <nav aria-label="Main menu" className="flex flex-col">
            {NAV_LINKS.map(({ label, to }) => (
              <Link key={label} to={to} className={navLinkClass} onClick={closeMenu}>
                {label}
              </Link>
            ))}
          </nav>
          <div className="mt-3">
            <AccountMenu stacked onNavigate={closeMenu} />
          </div>
        </div>
      )}
    </header>
  )
}
