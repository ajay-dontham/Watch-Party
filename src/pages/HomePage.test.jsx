import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/renderApp'

describe('home page', () => {
  it('explains the app and offers the three ways in', () => {
    renderApp('/')

    expect(
      screen.getByRole('heading', { level: 1, name: /movie night, perfectly in sync/i }),
    ).toBeVisible()

    const main = within(screen.getByRole('main'))
    expect(main.getByRole('link', { name: /create a watch party/i })).toHaveAttribute(
      'href',
      '/rooms/new',
    )
    expect(main.getByRole('link', { name: /join with a code/i })).toHaveAttribute('href', '/join')
    expect(main.getAllByRole('link', { name: /continue as a guest/i })[0]).toHaveAttribute(
      'href',
      '/guest',
    )
  })

  it('highlights the six features', () => {
    renderApp('/')

    const features = within(screen.getByRole('region', { name: /everything a watch party needs/i }))
    expect(features.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Synchronized playback',
      'Original quality',
      'Links, YouTube or your own file',
      'Chat while you watch',
      'No account needed',
      'The host sets the rules',
    ])
  })

  it('describes how it works in three steps', () => {
    renderApp('/')

    const steps = within(screen.getByRole('region', { name: /watching together in three steps/i }))
    expect(steps.getAllByRole('listitem')).toHaveLength(3)
  })
})
