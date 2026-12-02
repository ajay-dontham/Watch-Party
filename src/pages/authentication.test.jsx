import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authApi } from '@/services/api/authApi'
import { useAuthStore } from '@/stores/authStore'
import { GUEST, MEMBER, renderApp } from '@/test/renderApp'

vi.mock('@/services/api/authApi')

const session = (user) => ({ accessToken: 'token-1', expiresIn: 900_000, user })
const failure = (status, message = 'failed') => Object.assign(new Error(message), { status })
const header = () => within(screen.getByRole('banner'))

beforeEach(() => {
  authApi.logout.mockResolvedValue()
})

describe('signing in', () => {
  it('signs in and continues to the page that was asked for', async () => {
    authApi.login.mockResolvedValue(session(MEMBER))
    const { user, router } = renderApp('/login?next=/join')

    await user.type(screen.getByLabelText('Email'), '  asha@example.com ')
    await user.type(screen.getByLabelText('Password'), 'secret-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/join'))
    expect(authApi.login).toHaveBeenCalledWith({
      email: 'asha@example.com',
      password: 'secret-password',
    })
    expect(header().getByText('Asha')).toBeVisible()
  })

  it('explains a wrong email or password and lets the person try again', async () => {
    authApi.login.mockRejectedValue(failure(401))
    const { user, router } = renderApp('/login')

    await user.type(screen.getByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/email and password don't match/i)
    expect(router.state.location.pathname).toBe('/login')
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  })

  it('shows the server problem when the backend cannot be reached', async () => {
    authApi.login.mockRejectedValue(failure(0, "Can't reach the server."))
    const { user } = renderApp('/login')

    await user.type(screen.getByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('Password'), 'secret-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the server.")
  })

  it('checks the form before sending anything', async () => {
    const { user } = renderApp('/login')

    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Enter your email')).toBeVisible()
    expect(screen.getByText('Enter your password')).toBeVisible()

    await user.type(screen.getByLabelText('Email'), 'not-an-email')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Enter a valid email address')).toBeVisible()
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')

    expect(authApi.login).not.toHaveBeenCalled()
  })

  it('can show the password while typing', async () => {
    const { user } = renderApp('/login')
    const password = screen.getByLabelText('Password')
    expect(password).toHaveAttribute('type', 'password')

    await user.click(screen.getByRole('button', { name: 'Show password' }))
    expect(password).toHaveAttribute('type', 'text')

    await user.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(password).toHaveAttribute('type', 'password')
  })

  it('never sends someone to another website after signing in', async () => {
    authApi.login.mockResolvedValue(session(MEMBER))
    const { user, router } = renderApp('/login?next=https://evil.example')

    await user.type(screen.getByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('Password'), 'secret-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })
})

describe('creating an account', () => {
  it('creates the account, signs in and continues', async () => {
    authApi.register.mockResolvedValue({ userId: MEMBER.id })
    authApi.login.mockResolvedValue(session(MEMBER))
    const { user, router } = renderApp('/register')

    await user.type(screen.getByLabelText('Name'), 'Asha')
    await user.type(screen.getByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('Password'), 'secret-password')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(authApi.register).toHaveBeenCalledWith({
      displayName: 'Asha',
      email: 'asha@example.com',
      password: 'secret-password',
    })
    expect(header().getByText('Asha')).toBeVisible()
  })

  it('says so when the email already has an account', async () => {
    authApi.register.mockRejectedValue(failure(409, 'Email is already registered'))
    const { user } = renderApp('/register')

    await user.type(screen.getByLabelText('Name'), 'Asha')
    await user.type(screen.getByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('Password'), 'secret-password')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText(/account with this email already exists/i)).toBeVisible()
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
    expect(authApi.login).not.toHaveBeenCalled()
  })

  it('requires a name, a valid email and a password of at least 8 characters', async () => {
    const { user } = renderApp('/register')

    await user.type(screen.getByLabelText('Email'), 'asha@')
    await user.type(screen.getByLabelText('Password'), 'short')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText('Enter a name')).toBeVisible()
    expect(screen.getByText('Enter a valid email address')).toBeVisible()
    expect(screen.getByText('Use at least 8 characters')).toBeVisible()
    expect(authApi.register).not.toHaveBeenCalled()
  })
})

describe('continuing as a guest', () => {
  it('needs only a name', async () => {
    authApi.guest.mockResolvedValue(session(GUEST))
    const { user, router } = renderApp('/guest')

    await user.type(screen.getByLabelText('Your name'), '  Gita ')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(authApi.guest).toHaveBeenCalledWith({ displayName: 'Gita' })
    expect(header().getByText('Gita')).toBeVisible()
    expect(header().getByText('Guest')).toBeVisible()
  })

  it('asks for a name before sending anything', async () => {
    const { user } = renderApp('/guest')

    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(await screen.findByText('Enter a name')).toBeVisible()
    expect(authApi.guest).not.toHaveBeenCalled()
  })
})

describe('pages that need you to be signed in', () => {
  it('send a visitor to guest entry and bring them back afterwards', async () => {
    authApi.guest.mockResolvedValue(session(GUEST))
    const { user, router } = renderApp('/rooms/new')

    expect(router.state.location.pathname).toBe('/guest')
    expect(router.state.location.search).toBe('?next=%2Frooms%2Fnew')

    await user.type(screen.getByLabelText('Your name'), 'Gita')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/rooms/new'))
    // The router reports the new address a moment before the page is on screen
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Create a watch party' }),
    ).toBeVisible()
  })

  it('keep the destination when switching from guest entry to signing in', async () => {
    const { user, router } = renderApp('/rooms/new')

    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Sign in' }))

    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.search).toBe('?next=%2Frooms%2Fnew')
  })

  it('open straight away for someone who is signed in', () => {
    const { router } = renderApp('/rooms/new', { as: GUEST })

    expect(router.state.location.pathname).toBe('/rooms/new')
    expect(screen.getByRole('heading', { level: 1, name: 'Create a watch party' })).toBeVisible()
  })

  it('wait, without redirecting, while the session is still being checked', () => {
    const { router } = renderApp('/rooms/new', { as: 'restoring' })

    expect(screen.getByRole('status')).toHaveTextContent('Checking your session')
    expect(router.state.location.pathname).toBe('/rooms/new')
  })
})

describe('sign-in pages when already signed in', () => {
  it('move a signed-in member on', () => {
    const { router } = renderApp('/login', { as: MEMBER })

    expect(router.state.location.pathname).toBe('/')
  })

  it('let a guest sign in or create an account', () => {
    const { router } = renderApp('/login', { as: GUEST })

    expect(router.state.location.pathname).toBe('/login')
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
  })

  it('do not offer guest entry to someone who is already in', () => {
    const { router } = renderApp('/guest?next=/join', { as: GUEST })

    expect(router.state.location.pathname).toBe('/join')
  })
})

describe('the header account area', () => {
  it('offers sign in and account creation to visitors', () => {
    renderApp('/')

    expect(header().getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    expect(header().getByRole('link', { name: 'Create account' })).toHaveAttribute(
      'href',
      '/register',
    )
    expect(header().queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument()
  })

  it('shows who is signed in and signs them out', async () => {
    const { user, router } = renderApp('/rooms/new', { as: MEMBER })
    expect(header().getByText('Asha')).toBeVisible()
    expect(header().queryByRole('link', { name: 'Create account' })).not.toBeInTheDocument()

    await user.click(header().getByRole('button', { name: 'Sign out' }))

    await waitFor(() => expect(useAuthStore.getState().status).toBe('signedOut'))
    expect(authApi.logout).toHaveBeenCalled()
    expect(useAuthStore.getState().accessToken).toBeNull()
    // Back on the home page, not bounced to a sign-in page
    expect(router.state.location.pathname).toBe('/')
    expect(await header().findByRole('link', { name: 'Sign in' })).toBeVisible()
  })

  it('shows nothing misleading while the session is still being checked', () => {
    renderApp('/', { as: 'restoring' })

    expect(header().queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
    expect(header().queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument()
  })
})
