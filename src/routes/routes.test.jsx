import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { GUEST, renderApp } from '@/test/renderApp'

describe('navigation', () => {
  it('offers sign in and account creation in the header', () => {
    renderApp('/')

    const header = within(screen.getByRole('banner'))
    expect(header.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    expect(header.getByRole('link', { name: 'Create account' })).toHaveAttribute(
      'href',
      '/register',
    )
  })

  it('links the main navigation to the home page sections and to joining', () => {
    renderApp('/login')

    const nav = within(screen.getByRole('navigation', { name: 'Main' }))
    expect(nav.getByRole('link', { name: 'Watch or listen' })).toHaveAttribute('href', '/#parties')
    expect(nav.getByRole('link', { name: 'How it works' })).toHaveAttribute(
      'href',
      '/#how-it-works',
    )
    expect(nav.getByRole('link', { name: 'Join a party' })).toHaveAttribute('href', '/join')
  })

  it('moves between pages without reloading, and the logo leads home', async () => {
    const { user, router } = renderApp('/', { as: GUEST })

    await user.click(
      within(screen.getByRole('main')).getByRole('link', { name: /join with a code/i }),
    )
    expect(router.state.location.pathname).toBe('/join')
    expect(screen.getByRole('heading', { level: 1, name: 'Join a watch party' })).toBeVisible()

    await user.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Watch Party' }))
    expect(router.state.location.pathname).toBe('/')
    expect(screen.getByRole('heading', { level: 1, name: 'Press play together.' })).toBeVisible()
  })

  it('shows a helpful page for an unknown address', async () => {
    const { user, router } = renderApp('/no-such-page')

    expect(
      screen.getByRole('heading', { level: 1, name: /couldn't find that page/i }),
    ).toBeVisible()

    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Back to home' }))
    expect(router.state.location.pathname).toBe('/')
  })

  it('opens and closes the menu used on small screens', async () => {
    const { user, router } = renderApp('/', { as: GUEST })
    const toggle = screen.getByRole('button', { name: 'Open menu' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument()

    await user.click(toggle)
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )

    // Choosing a destination closes the menu again
    const menu = within(screen.getByRole('navigation', { name: 'Main menu' }))
    await user.click(menu.getByRole('link', { name: 'Join a party' }))
    expect(router.state.location.pathname).toBe('/join')
    expect(screen.queryByRole('navigation', { name: 'Main menu' })).not.toBeInTheDocument()
  })

  it('has a skip link to the page content for keyboard users', () => {
    renderApp('/')

    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main')
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main')
  })
})
