import { QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { preloadPages } from '@/routes/pages'
import { routes } from '@/routes/routes'
import { createQueryClient } from '@/services/api/queryClient'
import { AUTH_STATUS, useAuthStore } from '@/stores/authStore'

// Pages are downloaded on demand in the app. Tests have them ready before the first render,
// so a page is on screen as soon as it is routed to. (This runs after the test file's vi.mock
// calls, so the pages are loaded with the mocks in place.)
await preloadPages()

export const GUEST = { id: 'guest-1', displayName: 'Gita', email: null, guest: true }
export const MEMBER = { id: 'user-1', displayName: 'Asha', email: 'asha@example.com', guest: false }

/** Puts the auth store in a known state: signed out, still restoring, or signed in as `user`. */
export function setAuth(user) {
  if (user === 'restoring') {
    useAuthStore.setState({ status: AUTH_STATUS.restoring, user: null, accessToken: null })
  } else if (user) {
    useAuthStore.getState().setSession({ accessToken: 'test-token', expiresIn: 900_000, user })
  } else {
    useAuthStore.getState().clearSession()
  }
}

/**
 * Renders the whole app (real routes, real layout) at the given URL, in memory.
 * `user` is who is signed in: nobody by default, GUEST, MEMBER, or 'restoring'.
 * Returns Testing Library's helpers plus `user` events as `user` and `router` to inspect the URL.
 */
export function renderApp(path = '/', { as } = {}) {
  setAuth(as)
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const queryClient = createQueryClient()
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { ...view, router, queryClient, user: userEvent.setup() }
}
