import axios from 'axios'
import { API_BASE_URL } from '@/constants/config'

/**
 * The one error type the rest of the app sees from API calls.
 *
 * `status` is the HTTP status, or 0 when the server could not be reached.
 * `message` is safe to show to the user.
 */
export class ApiError extends Error {
  constructor({ status, message, cause }) {
    super(message, { cause })
    this.name = 'ApiError'
    this.status = status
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
  return new ApiError({ status, message, cause: error })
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

api.interceptors.request.use((config) => {
  const token = config.skipAuth ? null : auth.getAccessToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { config, response } = error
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
