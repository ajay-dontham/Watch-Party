import { api } from '@/services/api/client'

// Sign-in endpoints take no access token. `withCredentials` lets the browser store and send
// the HttpOnly session cookie, which only /api/auth/* uses.
const AUTH_REQUEST = { skipAuth: true, withCredentials: true }

/**
 * Every sign-in answer becomes the same shape, whatever the backend calls its fields:
 * { accessToken, expiresIn (ms), user: { id, displayName, email, guest } }
 */
function toSession({ accessToken, expiresIn, userId, guestId, displayName, email, guest }) {
  return {
    accessToken,
    expiresIn,
    user: {
      id: userId ?? guestId,
      displayName,
      email: email ?? null,
      guest: guest ?? Boolean(guestId),
    },
  }
}

export const authApi = {
  /** Creates an account. Does not sign in. */
  async register({ displayName, email, password }) {
    const { data } = await api.post(
      '/api/auth/register',
      { displayName, email, password },
      AUTH_REQUEST,
    )
    return data
  },

  async login({ email, password }) {
    const { data } = await api.post('/api/auth/login', { email, password }, AUTH_REQUEST)
    return toSession(data)
  },

  async guest({ displayName }) {
    const { data } = await api.post('/api/auth/guest', { displayName }, AUTH_REQUEST)
    return toSession(data)
  },

  /** Exchanges the session cookie for a new access token. Rejects with status 401 when signed out. */
  async refresh() {
    const { data } = await api.post('/api/auth/refresh', null, AUTH_REQUEST)
    return toSession(data)
  },

  async logout() {
    await api.post('/api/auth/logout', null, AUTH_REQUEST)
  },
}
