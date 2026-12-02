import { useEffect } from 'react'

export const SITE_NAME = 'Watch Party'

/**
 * Names the browser tab after the page: "Sign in · Watch Party". Without a title (the home
 * page) it is just the site's name, which is also what a page leaves behind when it goes.
 */
export function usePageTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · ${SITE_NAME}` : SITE_NAME
    return () => {
      document.title = SITE_NAME
    }
  }, [title])
}
