import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { GUEST, renderApp } from '@/test/renderApp'

describe('home page', () => {
  it('explains the app and offers the ways in', () => {
    renderApp('/')

    expect(screen.getByRole('heading', { level: 1, name: 'Press play together.' })).toBeVisible()

    const main = within(screen.getByRole('main'))
    expect(main.getByRole('link', { name: 'Start a party' })).toHaveAttribute('href', '/rooms/new')
    expect(main.getAllByRole('link', { name: /join with a code/i })[0]).toHaveAttribute(
      'href',
      '/join',
    )
    expect(main.getByRole('link', { name: 'Continue as a guest' })).toHaveAttribute(
      'href',
      '/guest',
    )
  })

  it('presents a video party and a music party, each with its own way in', () => {
    renderApp('/')

    const video = within(screen.getByRole('article', { name: 'Watch together' }))
    expect(video.getByText('Video Party')).toBeVisible()
    expect(video.getByRole('link', { name: /create a watch party/i })).toHaveAttribute(
      'href',
      '/rooms/new',
    )
    expect(video.getByRole('link', { name: 'Join a watch party' })).toHaveAttribute(
      'href',
      '/join?type=video',
    )

    const music = within(screen.getByRole('article', { name: 'Listen together' }))
    expect(music.getByText('Music Party')).toBeVisible()
    expect(music.getByRole('link', { name: /create a music party/i })).toHaveAttribute(
      'href',
      '/rooms/new?type=music',
    )
    expect(music.getByRole('link', { name: 'Join a music party' })).toHaveAttribute(
      'href',
      '/join?type=music',
    )
  })

  it('describes how it works in three steps', () => {
    renderApp('/')

    const steps = within(screen.getByRole('region', { name: 'How it works' }))
    expect(
      steps.getAllByRole('listitem').map((step) => step.querySelector('h3').textContent),
    ).toEqual(['Pick a party', 'Share the code', 'Press play'])
  })

  it('takes a code straight to the join page, filled in', async () => {
    const { user, router } = renderApp('/', { as: GUEST })

    const form = within(screen.getByRole('form', { name: 'Got a code?' }))
    await user.type(form.getByLabelText('Got a code?'), '7A4GLQ')
    await user.click(form.getByRole('button', { name: 'Join' }))

    expect(router.state.location.pathname).toBe('/join')
    expect(router.state.location.search).toBe('?code=7A4GLQ')
  })

  it('ends with the footer', () => {
    renderApp('/')

    expect(screen.getByRole('contentinfo')).toHaveTextContent(
      'Watch videos and listen to music together, in sync.',
    )
  })
})
