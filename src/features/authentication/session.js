import { authApi } from '@/services/api/authApi'
import { ApiError, configureApiAuth } from '@/services/api/client'
import { queryClient } from '@/services/api/queryClient'
import { AUTH_STATUS, useAuthStore } from '@/stores/authStore'

/*
 * The signed-in session: starting it, keeping its access token fresh, ending it,
 * and keeping every open tab in agreement.
 *
 * The access token is short-lived (15 minutes for accounts) and kept in memory. The backend's
 * HttpOnly session cookie is what lasts; POST /api/auth/refresh turns it into a new access token.
 */

// Renew this long before the access token expires
const REFRESH_MARGIN_MS = 60_000
// A token with less than this left is treated as expired by getFreshAccessToken()
const MIN_REMAINING_MS = 30_000
const RETRY_AFTER_NETWORK_ERROR_MS = 30_000

let refreshInFlight = null
let refreshTimer = null
// Goes up when someone signs in or out. A refresh that started before cannot then bring back the
// session it was renewing, or end the new one.
let generation = 0

function scheduleRefresh(delayMs) {
  clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => {
    refreshSession().catch((error) => {
      // Offline or server down: keep the session and try again. A 401 already ended it.
      if (error.status !== 401) {
        scheduleRefresh(RETRY_AFTER_NETWORK_ERROR_MS)
      }
    })
  }, delayMs)
}

function beginSession(session) {
  useAuthStore.getState().setSession(session)
  scheduleRefresh(Math.max(session.expiresIn - REFRESH_MARGIN_MS, 5_000))
}

function endSession() {
  generation += 1
  clearTimeout(refreshTimer)
  useAuthStore.getState().clearSession()
  queryClient.clear() // cached server data belonged to whoever was signed in
}

/**
 * Gets a new access token using the session cookie and returns it.
 * Calls made while one is already running share it, so the backend is asked only once.
 * Rejects with status 401 when there is no session any more (and signs out locally).
 */
export function refreshSession() {
  const startedIn = generation
  refreshInFlight ??= authApi
    .refresh()
    .then((session) => {
      if (generation !== startedIn) {
        // Signed out, or in as someone else, while this was on its way: its answer is stale
        const { accessToken } = useAuthStore.getState()
        if (accessToken) {
          return accessToken
        }
        throw new ApiError({
          status: 401,
          message: 'Your session has ended. Please sign in again.',
        })
      }
      beginSession(session)
      return session.accessToken
    })
    .catch((error) => {
      if (error.status === 401 && generation === startedIn) {
        endSession()
      }
      throw error
    })
    .finally(() => {
      refreshInFlight = null
    })
  return refreshInFlight
}

/** On startup: finds out whether this browser is signed in. Never rejects. */
export async function restoreSession() {
  try {
    await refreshSession()
  } catch {
    if (useAuthStore.getState().status === AUTH_STATUS.restoring) {
      endSession()
    }
  }
}

/**
 * An access token with enough life left to open a connection with (used for the WebSocket).
 * Rejects when signed out.
 */
export async function getFreshAccessToken() {
  const { accessToken, accessTokenExpiresAt } = useAuthStore.getState()
  if (accessToken && accessTokenExpiresAt - Date.now() > MIN_REMAINING_MS) {
    return accessToken
  }
  return refreshSession()
}

export async function signIn(credentials) {
  const session = await authApi.login(credentials)
  generation += 1
  beginSession(session)
  announce('signed-in')
}

/** Creates the account, then signs in with it. */
export async function signUp({ displayName, email, password }) {
  await authApi.register({ displayName, email, password })
  await signIn({ email, password })
}

export async function signInAsGuest({ displayName }) {
  const session = await authApi.guest({ displayName })
  generation += 1
  beginSession(session)
  announce('signed-in')
}

export async function signOut() {
  try {
    await authApi.logout()
  } catch {
    // Offline: the session cookie may survive on the server, but this browser forgets the token
  }
  endSession()
  announce('signed-out')
}

// ---- Other tabs ---------------------------------------------------------------------------
// The session cookie is shared by all tabs, so when one tab signs in or out, the others must
// follow, or they would keep acting as someone the browser no longer is.

const channel =
  typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('watch-party-auth')
channel?.unref?.() // Node (tests) only: do not keep the process alive

function announce(event) {
  channel?.postMessage(event)
}

channel?.addEventListener('message', ({ data }) => {
  if (data === 'signed-out') {
    endSession()
  } else if (data === 'signed-in') {
    // Adopt whichever session the cookie now holds
    refreshSession().catch(() => {})
  }
})

// Let the API client read the token and renew it after a 401
configureApiAuth({
  getAccessToken: () => useAuthStore.getState().accessToken,
  refreshAccessToken: refreshSession,
})
