import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppLayout } from '@/components/layout/AppLayout'
import { RouteErrorPage } from '@/pages/RouteErrorPage'
import { lazyPage } from '@/routes/lazyPage'
import { createQueryClient } from '@/services/api/queryClient'
import { roomApi } from '@/services/api/roomApi'
import { GUEST, MEMBER, renderApp, setAuth } from '@/test/renderApp'

// What every page gets from the frame around it: a name for the browser tab, the keyboard
// focus when it is navigated to, a spinner while its code downloads, and an error page.

vi.mock('@/services/api/roomApi')
vi.mock('@/services/websocket/roomSocket', async (original) => {
  const { createFakeRoomSocket } = await import('@/test/fakeRoomSocket')
  return { ...(await original()), createRoomSocket: createFakeRoomSocket }
})

describe('the name of the browser tab', () => {
  beforeEach(() => {
    document.title = 'Watch Party' // what index.html starts with
  })

  it.each([
    ['/', 'Watch Party'],
    ['/login', 'Sign in · Watch Party'],
    ['/register', 'Create your account · Watch Party'],
    ['/guest', 'Continue as a guest · Watch Party'],
    ['/no/such/page', "We couldn't find that page · Watch Party"],
  ])('on %s is "%s"', (path, title) => {
    renderApp(path)

    expect(document.title).toBe(title)
  })

  it.each([
    ['/rooms/new', 'Create a watch party · Watch Party'],
    ['/join', 'Join a watch party · Watch Party'],
  ])('on %s is "%s"', (path, title) => {
    renderApp(path, { as: GUEST })

    expect(document.title).toBe(title)
  })

  it('is the name of the room, once the room is open', async () => {
    roomApi.join.mockResolvedValue({
      code: 'ABC234',
      name: 'Friday movie night',
      hostId: MEMBER.id,
      hostName: MEMBER.displayName,
      playbackControl: 'EVERYONE',
      maxParticipants: 4,
      participants: [{ id: GUEST.id, displayName: GUEST.displayName, guest: true }],
    })

    renderApp('/rooms/ABC234', { as: GUEST })
    expect(document.title).toBe('Watch Party') // while entering

    await screen.findByRole('heading', { level: 1, name: 'Friday movie night' })
    expect(document.title).toBe('Friday movie night · Watch Party')
  })

  it('says so when the room cannot be opened', async () => {
    roomApi.join.mockRejectedValue(Object.assign(new Error('Room is full'), { status: 409 }))

    renderApp('/rooms/ABC234', { as: GUEST })

    await screen.findByRole('heading', { level: 1, name: 'This room is full' })
    expect(document.title).toBe('This room is full · Watch Party')
  })

  it('follows the visitor from page to page', async () => {
    const { user } = renderApp('/login')

    await user.click(
      within(screen.getByRole('main')).getByRole('link', { name: 'Create an account' }),
    )
    expect(document.title).toBe('Create your account · Watch Party')

    await user.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Watch Party' }))
    expect(document.title).toBe('Watch Party')
  })
})

describe('the keyboard focus', () => {
  it('is left alone when the app opens', () => {
    renderApp('/')

    expect(document.body).toHaveFocus()
  })

  it('moves to the page when the visitor goes to another one', async () => {
    const { user } = renderApp('/login')

    await user.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Watch Party' }))

    expect(screen.getByRole('main')).toHaveFocus()
  })

  it('stays with what the new page focuses itself, such as the first field of a form', async () => {
    const { user } = renderApp('/')

    await user.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Sign in' }))

    expect(screen.getByLabelText('Email')).toHaveFocus()
  })

  it('is not moved by a link to a section of the same page', async () => {
    const { user } = renderApp('/')
    const link = within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', {
      name: 'Features',
    })

    await user.click(link)

    expect(link).toHaveFocus()
  })
})

describe('a page that is downloaded on demand', () => {
  /** The app's frame around one page whose download the test controls. */
  function renderWithPage(load) {
    setAuth(null)
    const Page = lazyPage(load, 'Page')
    const router = createMemoryRouter(
      [
        {
          element: <AppLayout />,
          errorElement: <RouteErrorPage />,
          children: [{ path: '/', element: <Page /> }],
        },
      ],
      { initialEntries: ['/'] },
    )
    // Awaited: React's test mode only carries on with a component that suspended when it is
    return act(async () => {
      render(
        <QueryClientProvider client={createQueryClient()}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      )
    })
  }

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {}) // React reports caught errors
  })

  it('shows a spinner inside the frame until it has arrived', async () => {
    let arrive
    const load = () => new Promise((resolve) => (arrive = resolve))

    await renderWithPage(load)

    expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent('Loading…')
    expect(screen.getByRole('banner')).toBeVisible() // the header is already there

    await act(async () => arrive({ Page: () => <h1>Arrived</h1> }))
    expect(screen.getByRole('heading', { name: 'Arrived' })).toBeVisible()
  })

  it('explains, and offers a reload, when it cannot be downloaded', async () => {
    await renderWithPage(() =>
      Promise.reject(new TypeError('Failed to fetch dynamically imported module: /assets/x.js')),
    )

    expect(
      await screen.findByRole('heading', { level: 1, name: "This page didn't load" }),
    ).toBeVisible()
    expect(screen.getByText(/Check your connection and reload/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeVisible()
    expect(document.title).toBe("This page didn't load · Watch Party")
  })

  it('shows the error page, not a blank screen, when it crashes', async () => {
    await renderWithPage(async () => ({
      Page: () => {
        throw new Error('Cannot read properties of undefined')
      },
    }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeVisible()
    expect(screen.getByText(/ran into an unexpected problem/)).toBeVisible()
    expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/')
    await waitFor(() => expect(document.title).toBe('Something went wrong · Watch Party'))
  })
})
