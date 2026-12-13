import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { roomApi } from '@/services/api/roomApi'
import { GUEST, renderApp } from '@/test/renderApp'
import { RoomPreviewCard } from '@/components/room/RoomPreviewCard'
import { roomCodeIn } from './roomPreview'

vi.mock('@/services/api/roomApi')

describe('the room code in an address someone is going to', () => {
  it('is found in a room address or a join link, written any way', () => {
    expect(roomCodeIn('/music/ABC234')).toBe('ABC234')
    expect(roomCodeIn('/rooms/abc234')).toBe('ABC234')
    expect(roomCodeIn('/join?code=abc234')).toBe('ABC234')
    expect(roomCodeIn('/join?type=music&code=ABC234')).toBe('ABC234')
  })

  it('is not made up from anything else', () => {
    expect(roomCodeIn(null)).toBeNull()
    expect(roomCodeIn('/')).toBeNull()
    expect(roomCodeIn('/rooms/new')).toBeNull()
    expect(roomCodeIn('/join')).toBeNull()
    expect(roomCodeIn('/music/ABC234/extra')).toBeNull()
  })
})

describe('a room seen before joining it', () => {
  const base = {
    code: 'ABC234',
    name: 'Sunday chill',
    hostName: 'Asha',
    participantCount: 3,
    maxParticipants: 4,
  }

  it('says what a music room is playing and how many listen', () => {
    render(
      <RoomPreviewCard
        preview={{
          ...base,
          type: 'MUSIC',
          nowPlaying: { title: 'Neon Tide', artist: 'The Night Shift' },
        }}
      />,
    )
    expect(screen.getByRole('status')).toHaveTextContent(
      'You’re joiningSunday chillAsha is hosting · Neon Tide is playing · 3 listening',
    )
  })

  it('says what a video room is watching, or only who is there', () => {
    const { rerender } = render(
      <RoomPreviewCard
        preview={{ ...base, type: 'VIDEO', nowPlaying: { title: 'Movie night' } }}
      />,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Watching Movie night · 3 watching')

    rerender(<RoomPreviewCard preview={{ ...base, type: 'VIDEO', nowPlaying: null }} />)
    expect(screen.getByRole('status')).toHaveTextContent('Asha is hosting · 3 in the room')
  })

  it('is not shown until the room is known', () => {
    const { container } = render(<RoomPreviewCard preview={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('signing in on the way to a room', () => {
  it('shows the room before joining it, asked about without a sign-in', async () => {
    roomApi.preview.mockResolvedValue({
      code: 'ABC234',
      name: 'Sunday chill',
      type: 'MUSIC',
      hostName: 'Asha',
      participantCount: 3,
      maxParticipants: 4,
      nowPlaying: { title: 'Neon Tide', artist: 'The Night Shift' },
    })

    renderApp('/guest?next=%2Fmusic%2FABC234')

    const preview = within(await screen.findByRole('status'))
    expect(preview.getByText('Sunday chill')).toBeVisible()
    expect(preview.getByText(/Neon Tide is playing/)).toBeVisible()
    expect(roomApi.preview).toHaveBeenCalledWith('ABC234', expect.anything())
    expect(
      screen.getByRole('heading', { level: 1, name: 'What should we call you?' }),
    ).toBeVisible()
  })
})

describe('typing a code on the join page', () => {
  it('shows the room it opens once the whole code is typed', async () => {
    roomApi.preview.mockResolvedValue({
      code: 'K3MZ8P',
      name: 'Friday movie night',
      type: 'VIDEO',
      hostName: 'Ravi',
      participantCount: 1,
      maxParticipants: 4,
      nowPlaying: { title: 'Big Buck Bunny' },
    })
    const { user } = renderApp('/join', { as: GUEST })

    await user.type(screen.getByLabelText('Room code'), 'k3mz8')
    // Five characters are no code: nothing is asked
    expect(roomApi.preview).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('Room code'), 'p')

    const preview = within(await screen.findByRole('status'))
    expect(preview.getByText('This code opens')).toBeVisible()
    expect(preview.getByText('Friday movie night')).toBeVisible()
    expect(preview.getByText(/Watching Big Buck Bunny · 1 watching/)).toBeVisible()
    expect(roomApi.preview).toHaveBeenCalledWith('K3MZ8P', expect.anything())
  })
})
