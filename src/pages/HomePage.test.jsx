import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/renderApp'

describe('home page', () => {
  it('explains the app and offers the ways in', () => {
    renderApp('/')

    expect(
      screen.getByRole('heading', { level: 1, name: /movies and music, perfectly in sync/i }),
    ).toBeVisible()

    const main = within(screen.getByRole('main'))
    expect(main.getByRole('link', { name: /join with a code/i })).toHaveAttribute('href', '/join')
    expect(main.getAllByRole('link', { name: /continue as a guest/i })[0]).toHaveAttribute(
      'href',
      '/guest',
    )
  })

  it('presents a video party and a music party, each with its own way in', () => {
    renderApp('/')

    const video = within(
      screen.getByRole('article', { name: 'Watch videos together with friends.' }),
    )
    expect(video.getByText('Video Party')).toBeVisible()
    expect(video.getByRole('link', { name: /create a watch party/i })).toHaveAttribute(
      'href',
      '/rooms/new',
    )
    expect(video.getByRole('link', { name: 'Join a watch party' })).toHaveAttribute(
      'href',
      '/join?type=video',
    )

    const music = within(
      screen.getByRole('article', { name: 'Listen to music together with friends.' }),
    )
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

  it('highlights the features of both parties', () => {
    renderApp('/')

    const features = within(screen.getByRole('region', { name: /everything a party needs/i }))
    expect(features.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Synchronized playback',
      'Original quality',
      'Videos from links, YouTube or a file',
      'Songs from YouTube Music, Spotify or a file',
      'Lyrics that follow along',
      'Chat while you watch or listen',
      'No account needed',
      'The host sets the rules',
    ])
  })

  it('describes how it works in three steps', () => {
    renderApp('/')

    const steps = within(screen.getByRole('region', { name: /together in three steps/i }))
    expect(
      steps.getAllByRole('listitem').map((step) => step.querySelector('h3').textContent),
    ).toEqual(['Choose your party', 'Share the code', 'Press play'])
  })

  it('ends with a way into either party', () => {
    renderApp('/')

    const end = within(screen.getByRole('region', { name: 'Ready when your friends are' }))
    expect(end.getByRole('link', { name: 'Start a video party' })).toHaveAttribute(
      'href',
      '/rooms/new',
    )
    expect(end.getByRole('link', { name: 'Start a music party' })).toHaveAttribute(
      'href',
      '/rooms/new?type=music',
    )
    expect(end.getByRole('link', { name: 'Continue as a guest' })).toHaveAttribute('href', '/guest')
    expect(screen.getByRole('contentinfo')).toHaveTextContent(
      'Watch videos and listen to music together, in sync.',
    )
  })
})
