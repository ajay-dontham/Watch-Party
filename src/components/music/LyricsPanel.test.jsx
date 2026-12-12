import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { INITIAL_PLAYER_STATE } from '@/services/video/playerState'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'
import { LyricsView } from './LyricsPanel'

// What the lyrics panel shows for each answer. Looking the lyrics up is in musicLyrics.test.jsx.

const TRACK = { id: 't1', title: 'Midnight City', artist: 'M83' }
const LINES = [
  { timeMs: 5_000, text: 'Waiting in a car' },
  { timeMs: 9_000, text: 'Waiting for a ride in the dark' },
  { timeMs: 14_000, text: '' },
  { timeMs: 20_000, text: 'The city is my church' },
]

const at = (seconds) =>
  act(() =>
    useMusicPlayerStore.setState({ player: { ...INITIAL_PLAYER_STATE, currentTime: seconds } }),
  )
const sung = () =>
  screen.queryByText((_, element) => element?.getAttribute('aria-current') === 'true')

let scrollTo

beforeEach(() => {
  useMusicPlayerStore.getState().reset()
  scrollTo = vi.fn()
  Element.prototype.scrollTo = scrollTo
})

const synced = { status: 'synced', lines: LINES, source: 'LRCLIB' }

describe('timed lyrics', () => {
  it('light the line being sung, also after a seek', () => {
    render(<LyricsView track={TRACK} lyrics={synced} />)

    at(2)
    expect(sung()).toBeNull() // before the first line

    at(10)
    expect(sung()).toHaveTextContent('Waiting for a ride in the dark')

    at(16)
    expect(sung()).toHaveTextContent('♪') // an instrumental moment

    at(6) // seeked back
    expect(sung()).toHaveTextContent('Waiting in a car')
  })

  it('keep the line being sung in view by scrolling the panel, never the page', () => {
    render(<LyricsView track={TRACK} lyrics={synced} />)
    scrollTo.mockClear()

    at(21)

    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo.mock.contexts[0]).toBe(screen.getByLabelText('Lyrics'))
  })

  it('stay where the listener scrolled them for a while', () => {
    render(<LyricsView track={TRACK} lyrics={synced} />)
    fireEvent.wheel(screen.getByLabelText('Lyrics'))
    scrollTo.mockClear()

    at(21)

    expect(sung()).toHaveTextContent('The city is my church')
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('credit who found them', () => {
    render(<LyricsView track={TRACK} lyrics={synced} />)
    expect(screen.getByText('Lyrics from LRCLIB')).toBeVisible()
  })
})

describe('other lyrics', () => {
  it('plain lyrics are shown as they are, and never look timed', () => {
    render(
      <LyricsView
        track={TRACK}
        lyrics={{ status: 'plain', text: 'Waiting in a car\nWaiting', source: 'LRCLIB' }}
      />,
    )
    at(10)

    expect(screen.getByText(/not timed to this recording/)).toBeVisible()
    expect(screen.getByText(/Waiting in a car/)).toBeVisible()
    expect(screen.getByText('Lyrics from LRCLIB')).toBeVisible()
    expect(sung()).toBeNull()
  })

  it('an instrumental says it has no words', () => {
    render(<LyricsView track={TRACK} lyrics={{ status: 'instrumental', source: 'LRCLIB' }} />)
    expect(screen.getByText('An instrumental')).toBeVisible()
  })

  it('without a song, says what the panel is for', () => {
    render(<LyricsView track={null} lyrics={{ status: 'idle' }} />)
    expect(screen.getByText('No song playing')).toBeVisible()
  })

  it('shows that it is looking', () => {
    render(<LyricsView track={TRACK} lyrics={{ status: 'loading' }} />)
    expect(screen.getByRole('status', { name: 'Looking for the lyrics' })).toBeVisible()
  })
})

describe('when there are none', () => {
  it('offers a search by another name, filled in with the song’s', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn()
    render(<LyricsView track={TRACK} lyrics={{ status: 'unavailable' }} onSearch={onSearch} />)

    expect(screen.getByText('No lyrics found')).toBeVisible()
    const form = screen.getByRole('form', { name: 'Search for the lyrics by name' })
    expect(screen.getByLabelText('Song')).toHaveValue('Midnight City')
    expect(screen.getByLabelText('Artist')).toHaveValue('M83')

    await user.clear(screen.getByLabelText('Song'))
    await user.type(screen.getByLabelText('Song'), ' Wait ')
    await user.click(within(form).getByRole('button', { name: 'Search' }))

    expect(onSearch).toHaveBeenCalledWith({ title: 'Wait', artist: 'M83' })
  })

  it('says when the other name found nothing either', () => {
    render(
      <LyricsView
        track={TRACK}
        lyrics={{ status: 'unavailable' }}
        onSearch={() => {}}
        search={{ title: 'Wait', artist: 'M83' }}
      />,
    )
    expect(screen.getByText(/Nothing for “Wait” by M83 either/)).toBeVisible()
    expect(screen.getByLabelText('Song')).toHaveValue('Wait')
  })

  it('a song name is needed to search', async () => {
    const user = userEvent.setup()
    render(<LyricsView track={TRACK} lyrics={{ status: 'unavailable' }} onSearch={() => {}} />)

    await user.clear(screen.getByLabelText('Song'))

    expect(screen.getByRole('button', { name: 'Search' })).toBeDisabled()
  })
})

it('a failed lookup can be tried again', async () => {
  const user = userEvent.setup()
  const onRetry = vi.fn()
  render(<LyricsView track={TRACK} lyrics={{ status: 'error' }} onRetry={onRetry} />)

  expect(screen.getByText('Lyrics can’t be looked up right now')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Try again' }))

  expect(onRetry).toHaveBeenCalledTimes(1)
})

describe('a song known by its title alone (a Spotify link)', () => {
  const SPOTIFY_TRACK = { id: 's1', title: 'Never Gonna Give You Up', artist: null }

  it('says whose song the lyrics were matched to, and offers to search if it is not that one', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn()
    render(
      <LyricsView
        track={SPOTIFY_TRACK}
        lyrics={{ ...synced, matchedArtist: 'Rick Astley' }}
        onSearch={onSearch}
      />,
    )

    expect(screen.getByText(/Matched by the song’s title: Rick Astley’s song\./)).toBeVisible()
    expect(screen.queryByRole('form', { name: 'Search for the lyrics by name' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Not this song?' }))
    await user.type(screen.getByLabelText('Artist'), 'Halocene')
    await user.click(screen.getByRole('button', { name: 'Search' }))

    expect(onSearch).toHaveBeenCalledWith({ title: 'Never Gonna Give You Up', artist: 'Halocene' })
  })

  it('says nothing of the kind for lyrics found by the song’s own artist', () => {
    render(<LyricsView track={TRACK} lyrics={synced} onSearch={vi.fn()} />)

    expect(screen.queryByText(/Matched by the song’s title/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Not this song?' })).toBeNull()
  })

  it('while Spotify plays its preview, shows timed lyrics as words that do not follow along', () => {
    render(<LyricsView track={SPOTIFY_TRACK} lyrics={synced} followAlong={false} />)
    at(10)

    expect(screen.getByText(/Spotify is playing its 30-second preview/)).toBeVisible()
    expect(screen.getByText(/Waiting for a ride in the dark/)).toBeVisible()
    expect(sung()).toBeNull()
    expect(screen.queryByRole('region', { name: 'Lyrics' })).toBeNull()
    expect(screen.getByText('Lyrics from LRCLIB')).toBeVisible()
  })
})
