import { Suspense, useEffect, useRef } from 'react'
import { Outlet, ScrollRestoration, useLocation } from 'react-router'
import { PageSpinner } from '@/components/common/PageSpinner'
import { PageLoadingBar } from '@/components/layout/PageLoadingBar'
import { ServerWakeNotice } from '@/components/layout/ServerWakeNotice'
import { SiteFooter } from '@/components/layout/SiteFooter'
import { SiteHeader } from '@/components/layout/SiteHeader'

/** The frame around every regular page: header, page content, footer. */
export function AppLayout() {
  const { pathname } = useLocation()
  const main = useRef(null)
  const isFirstPage = useRef(true)

  // Going to another page moves the keyboard focus to it. Otherwise it stays on the link that
  // was pressed (or, when that link is gone, nowhere), and someone using a keyboard or a screen
  // reader has to find their way from the top again. A page that focuses something itself,
  // such as a form's first field, keeps that.
  useEffect(() => {
    if (isFirstPage.current) {
      isFirstPage.current = false
      return
    }
    if (!main.current.contains(document.activeElement)) {
      main.current.focus({ preventScroll: true })
    }
  }, [pathname])

  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>

      <PageLoadingBar />
      <SiteHeader />
      <ServerWakeNotice />
      <main id="main" ref={main} tabIndex={-1} className="flex-1 outline-none">
        {/* While the code of a page that is downloaded on demand is on its way */}
        <Suspense fallback={<PageSpinner label="Loading…" />}>
          {/*
           * Each page fades in when the address changes (not for /#section links). Only its
           * opacity: a transform here would move what a page fixes to the screen.
           */}
          <div
            key={pathname}
            className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300"
          >
            <Outlet />
          </div>
        </Suspense>
      </main>
      <SiteFooter />

      {/* Scrolls to the top on navigation, or to the section for links like /#features */}
      <ScrollRestoration />
    </div>
  )
}
