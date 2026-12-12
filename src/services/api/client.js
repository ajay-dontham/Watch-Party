import axios from 'axios'
import { API_BASE_URL } from '@/constants/config'
import { createServerWake } from '@/services/api/serverWake'
import { useServerStore } from '@/stores/serverStore'

/**
 * The one error type the rest of the app sees from API calls.
 *
 * `status` is the HTTP status, or 0 when the server could not be reached.
 * `message` is safe to show to the user.
 * `data` is the backend's answer (problem details) when there was one, for errors that carry more,
 * such as `{ code: 'ROOM_TYPE_MISMATCH', roomType }`.
 */
export class ApiError extends Error {
  constructor({ status, message, cause, data = null }) {
    super(message, { cause })
    this.name = 'ApiError'
    this.status = status
    this.data = data
  }
}

const FALLBACK_MESSAGES = {
  0: "Can't reach the server. Check your connection and try again.",
  401: 'Your session has ended. Please sign in again.',
  403: "You don't have permission to do that.",
  404: "We couldn't find that.",
  413: 'That file is too large.',
}

function toApiError(error) {
  if (error instanceof ApiError) {
    return error
  }
  const status = error.response?.status ?? 0
  // The backend answers errors as problem details: { status, title, detail }
  const detail = error.response?.data?.detail
  const message =
    (typeof detail === 'string' && detail) ||
    FALLBACK_MESSAGES[status] ||
    'Something went wrong. Please try again.'
  const data = error.response?.data
  return new ApiError({
    status,
    message,
    cause: error,
    data: data && typeof data === 'object' ? data : null,
  })
}

/** True for a request that was cancelled on purpose (for example when a page was left). */
export function isCancelled(error) {
  return axios.isCancel(error) || axios.isCancel(error?.cause)
}

// How the client gets the current access token and a new one. Set by the authentication
// feature at startup, so this module does not depend on it.
let auth = {
  getAccessToken: () => null,
  refreshAccessToken: null,
}

export function configureApiAuth(handlers) {
  auth = { ...auth, ...handlers }
}

/**
 * The Axios instance every REST call goes through.
 *
 * Per-request option `skipAuth: true` sends the request without an access token and without
 * the retry below. The sign-in endpoints use it.
 */
export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15_000,
  headers: { Accept: 'application/json' },
})

// Public, and allowed from the frontend's address like the rest of the API
const HEALTH_PATH = '/actuator/health'

// When the server last answered, shared by this site's tabs and page loads (a number, ms)
const HEARD_AT_KEY = 'watch-party.server-heard-at'
const serverMemory = {
  load() {
    try {
      const value = Number(localStorage.getItem(HEARD_AT_KEY))
      return Number.isFinite(value) && value > 0 ? value : null
    } catch {
      return null // storage unavailable (a private window, say): this page checks for itself
    }
  },
  save(ms) {
    try {
      localStorage.setItem(HEARD_AT_KEY, String(ms))
    } catch {
      // as above
    }
  },
}

/**
 * Holds requests while a backend that went to sleep starts again (see serverWake.js). Any answer
 * from the server shows that it is awake; tests mark it as just heard from before each test.
 */
export const serverWake = createServerWake({
  check: (timeout) =>
    api.get(HEALTH_PATH, { skipWake: true, skipAuth: true, timeout }).then(
      () => undefined,
      (error) => {
        if (error.status > 0) {
          return // it answered, with an error status: it is running
        }
        throw error
      },
    ),
  onWaitingChange: (waking) => useServerStore.setState({ waking }),
  memory: serverMemory,
})

// One step, so that it does not depend on the order Axios runs interceptors in: wait for the
// server first, then add the token that is current when the request really goes out (a wait can
// last minutes, long enough for the token to be renewed or for someone else to sign in).
api.interceptors.request.use(async (config) => {
  if (!config.skipWake) {
    await serverWake.ready(config.signal)
  }
  const token = config.skipAuth ? null : auth.getAccessToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => {
    serverWake.heard()
    return response
  },
  async (error) => {
    const { config, response } = error
    if (response) {
      serverWake.heard()
    }
    const canRetry =
      response?.status === 401 && config && !config.skipAuth && !config.retriedAfterRefresh

    // The access token expired: get a new one with the session cookie and repeat the call once
    if (canRetry && auth.refreshAccessToken) {
      config.retriedAfterRefresh = true
      let token
      try {
        token = await auth.refreshAccessToken()
      } catch {
        throw toApiError(error) // the session is over; report the original 401
      }
      config.headers.Authorization = `Bearer ${token}`
      return api.request(config)
    }

    throw toApiError(error)
  },
)
