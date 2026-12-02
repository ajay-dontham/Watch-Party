// The only place that reads environment variables. Everything else imports from here.

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL

if (!apiBaseUrl) {
  throw new Error(
    'VITE_API_BASE_URL is not set. Copy .env.example to .env.local and restart the dev server.',
  )
}

/** The backend's STOMP-over-WebSocket endpoint for a REST base URL (http -> ws, https -> wss). */
export function webSocketUrl(baseUrl) {
  return `${baseUrl.replace(/\/+$/, '').replace(/^http/, 'ws')}/ws`
}

/** Base URL of the backend REST API, without a trailing slash. */
export const API_BASE_URL = apiBaseUrl.replace(/\/+$/, '')

export const WS_URL = webSocketUrl(API_BASE_URL)
