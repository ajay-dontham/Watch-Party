import { create } from 'zustand'

export const AUTH_STATUS = {
  /** The app just loaded and is asking the backend whether a session exists. */
  restoring: 'restoring',
  signedIn: 'signedIn',
  signedOut: 'signedOut',
}

const SIGNED_OUT = { user: null, accessToken: null, accessTokenExpiresAt: 0 }

/**
 * Who is signed in. The access token lives only here, in memory: it is never written to
 * localStorage or a URL. What survives a page reload is the HttpOnly session cookie, which
 * the app exchanges for a new access token on startup (see features/authentication/session.js).
 */
export const useAuthStore = create((set) => ({
  status: AUTH_STATUS.restoring,
  ...SIGNED_OUT,

  /** @param session { accessToken, expiresIn (ms), user: { id, displayName, email, guest } } */
  setSession: ({ accessToken, expiresIn, user }) =>
    set({
      status: AUTH_STATUS.signedIn,
      user,
      accessToken,
      accessTokenExpiresAt: Date.now() + expiresIn,
    }),

  clearSession: () => set({ status: AUTH_STATUS.signedOut, ...SIGNED_OUT }),
}))
