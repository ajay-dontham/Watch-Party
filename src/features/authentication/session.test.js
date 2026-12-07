import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authApi } from '@/services/api/authApi'
import { AUTH_STATUS, useAuthStore } from '@/stores/authStore'
import {
  getFreshAccessToken,
  refreshSession,
  restoreSession,
  signIn,
  signInAsGuest,
  signOut,
  signUp,
} from './session'

vi.mock('@/services/api/authApi')

const USER = { id: 'user-1', displayName: 'Asha', email: 'asha@example.com', guest: false }
const FIFTEEN_MINUTES = 900_000

function session(accessToken = 'token-1', user = USER) {
  return { accessToken, expiresIn: FIFTEEN_MINUTES, user }
}

function failure(status) {
  return Object.assign(new Error('failed'), { status })
}

const auth = () => useAuthStore.getState()

beforeEach(() => {
  useAuthStore.setState({ status: AUTH_STATUS.restoring, user: null, accessToken: null })
})

afterEach(async () => {
  vi.useRealTimers()
  authApi.logout.mockResolvedValue()
  await signOut() // also cancels the scheduled token renewal
})

describe('restoring the session when the app starts', () => {
  it('signs in when the browser has a session', async () => {
    authApi.refresh.mockResolvedValue(session())

    await restoreSession()

    expect(auth()).toMatchObject({ status: 'signedIn', user: USER, accessToken: 'token-1' })
    expect(auth().accessTokenExpiresAt).toBeGreaterThan(Date.now())
  })

  it('ends up signed out when there is no session', async () => {
    authApi.refresh.mockRejectedValue(failure(401))

    await restoreSession()

    expect(auth()).toMatchObject({ status: 'signedOut', user: null, accessToken: null })
  })

  it('ends up signed out, without throwing, when the server cannot be reached', async () => {
    authApi.refresh.mockRejectedValue(failure(0))

    await expect(restoreSession()).resolves.toBeUndefined()

    expect(auth().status).toBe('signedOut')
  })
})

describe('renewing the access token', () => {
  it('asks the backend only once when several callers need a new token together', async () => {
    authApi.refresh.mockResolvedValue(session('token-2'))

    const tokens = await Promise.all([refreshSession(), refreshSession(), refreshSession()])

    expect(tokens).toEqual(['token-2', 'token-2', 'token-2'])
    expect(authApi.refresh).toHaveBeenCalledTimes(1)
  })

  it('signs out when the session has ended on the server', async () => {
    authApi.login.mockResolvedValue(session())
    await signIn({ email: USER.email, password: 'secret-password' })
    authApi.refresh.mockRejectedValue(failure(401))

    await expect(refreshSession()).rejects.toMatchObject({ status: 401 })

    expect(auth().status).toBe('signedOut')
  })

  it('stays signed in through a network failure', async () => {
    authApi.login.mockResolvedValue(session())
    await signIn({ email: USER.email, password: 'secret-password' })
    authApi.refresh.mockRejectedValue(failure(0))

    await expect(refreshSession()).rejects.toMatchObject({ status: 0 })

    expect(auth()).toMatchObject({ status: 'signedIn', accessToken: 'token-1' })
  })

  it('renews by itself a minute before the token expires', async () => {
    vi.useFakeTimers()
    authApi.login.mockResolvedValue(session('token-1'))
    authApi.refresh.mockResolvedValue(session('token-2'))
    await signIn({ email: USER.email, password: 'secret-password' })

    await vi.advanceTimersByTimeAsync(FIFTEEN_MINUTES - 61_000)
    expect(authApi.refresh).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(2_000)
    expect(authApi.refresh).toHaveBeenCalledTimes(1)
    expect(auth().accessToken).toBe('token-2')
  })

  it('hands out the current token while it is fresh, and a new one when it is about to expire', async () => {
    vi.useFakeTimers()
    authApi.login.mockResolvedValue(session('token-1'))
    authApi.refresh.mockResolvedValue(session('token-2'))
    await signIn({ email: USER.email, password: 'secret-password' })

    await expect(getFreshAccessToken()).resolves.toBe('token-1')
    expect(authApi.refresh).not.toHaveBeenCalled()

    // 20 seconds left: not enough to open a connection with
    vi.setSystemTime(Date.now() + FIFTEEN_MINUTES - 20_000)
    await expect(getFreshAccessToken()).resolves.toBe('token-2')
  })
})

describe('signing in and out', () => {
  it('creates the account and then signs in with it', async () => {
    authApi.register.mockResolvedValue({ userId: USER.id })
    authApi.login.mockResolvedValue(session())

    await signUp({ displayName: 'Asha', email: USER.email, password: 'secret-password' })

    expect(authApi.register).toHaveBeenCalledWith({
      displayName: 'Asha',
      email: USER.email,
      password: 'secret-password',
    })
    expect(authApi.login).toHaveBeenCalledWith({ email: USER.email, password: 'secret-password' })
    expect(auth()).toMatchObject({ status: 'signedIn', user: USER })
  })

  it('does not sign in when the account could not be created', async () => {
    authApi.register.mockRejectedValue(failure(409))

    await expect(
      signUp({ displayName: 'Asha', email: USER.email, password: 'secret-password' }),
    ).rejects.toMatchObject({ status: 409 })

    expect(authApi.login).not.toHaveBeenCalled()
    expect(auth().status).not.toBe('signedIn')
  })

  it('signs in guests', async () => {
    const guest = { id: 'guest-1', displayName: 'Gita', email: null, guest: true }
    authApi.guest.mockResolvedValue(session('guest-token', guest))

    await signInAsGuest({ displayName: 'Gita' })

    expect(auth()).toMatchObject({ status: 'signedIn', user: guest, accessToken: 'guest-token' })
  })

  it('forgets the token when signing out, even if the server cannot be told', async () => {
    authApi.login.mockResolvedValue(session())
    await signIn({ email: USER.email, password: 'secret-password' })
    authApi.logout.mockRejectedValue(failure(0))

    await signOut()

    expect(authApi.logout).toHaveBeenCalled()
    expect(auth()).toMatchObject({ status: 'signedOut', user: null, accessToken: null })
  })

  it('stays signed out when a token renewal that started before signing out answers after it', async () => {
    authApi.login.mockResolvedValue(session())
    await signIn({ email: USER.email, password: 'secret-password' })
    let answer
    authApi.refresh.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const renewal = refreshSession().catch((error) => error)

    authApi.logout.mockResolvedValue()
    await signOut()
    answer(session('token-from-before'))

    expect((await renewal).status).toBe(401)
    expect(auth()).toMatchObject({ status: 'signedOut', accessToken: null })
  })

  it('keeps a new sign-in when a renewal of the previous session answers after it', async () => {
    authApi.login.mockResolvedValue(session())
    await signIn({ email: USER.email, password: 'secret-password' })
    let answer
    authApi.refresh.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const renewal = refreshSession()

    const RAVI = { id: 'user-2', displayName: 'Ravi', email: 'ravi@example.com', guest: false }
    authApi.login.mockResolvedValue(session('token-ravi', RAVI))
    await signIn({ email: RAVI.email, password: 'another-password' })
    answer(session('token-from-before'))

    expect(await renewal).toBe('token-ravi')
    expect(auth()).toMatchObject({ status: 'signedIn', accessToken: 'token-ravi', user: RAVI })
  })
})
