import { PATHS } from '@/routes/paths'

const NEXT_PARAM = 'next'

/**
 * Where to go after signing in: the page the person was trying to reach, kept in `?next=`.
 * Only paths inside this app are accepted, so a crafted link cannot send someone to another site.
 */
export function nextPathFrom(searchParams, fallback = PATHS.home) {
  const next = searchParams.get(NEXT_PARAM)
  const isInternal = next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\')
  return isInternal ? next : fallback
}

/** A link to a sign-in page that remembers where to return to. */
export function withNext(pathname, next) {
  return next && next !== PATHS.home
    ? { pathname, search: `?${new URLSearchParams({ [NEXT_PARAM]: next })}` }
    : { pathname }
}
