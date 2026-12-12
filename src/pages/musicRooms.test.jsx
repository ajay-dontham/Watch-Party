import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { roomApi } from '@/services/api/roomApi'
import { GUEST, MEMBER, renderApp } from '@/test/renderApp'

// Music rooms beside video rooms: creating one, joining one, and every way of opening a room at
// the other type's address. The room itself (player, queue) comes with its own tests.

vi.mock('@/services/api/roomApi')
vi.mock('@/services/websocket/roomSocket', async (original) => {
  const { createFakeRoomSocket } = await import('@/test/fakeRoomSocket')
  return { ...(await original()), createRoomSocket: createFakeRoomSocket }
})

const person = ({ id, displayName, guest }) => ({
  id,
  displayName,
  guest,
  joinedAt: '2026-12-01T10:00:00Z',
})

/** A room hosted by Asha (MEMBER), of the given type. */
function roomOf(type, ...others) {
  return {
    code: 'ABC234',
    name: type === 'MUSIC' ? 'Sunday chill' : 'Friday movie night',
    type,
    hostId: MEMBER.id,
    hostName: MEMBER.displayName,
    createdAt: '2026-12-01T10:00:00Z',
    playbackControl: 'EVERYONE',
    maxParticipants: 4,
    participants: [MEMBER, ...others].map(person),
    serverTime: Date.now(),
  }
}

/** What the backend answers when a room is opened as the other type. */
const otherType = (roomType) =>
  Object.assign(new Error(`This code belongs to a ${roomType.toLowerCase()} room`), {
    status: 409,
    data: { code: 'ROOM_TYPE_MISMATCH', roomType },
  })

const main = () => within(screen.getByRole('main'))

let current

beforeEach(() => {
  current = roomOf('MUSIC')
  roomApi.get.mockImplementation(async () => current)
  roomApi.leave.mockResolvedValue()
  // The backend refuses a join as the wrong type, like the real one
  roomApi.join.mockImplementation(async (code, { type } = {}) => {
    if (type && type !== current.type) {
      throw otherType(current.type)
    }
    return current
  })
})

describe('creating a music party', () => {
  it('starts as a music party from the music address, and opens a music room', async () => {
    roomApi.create.mockImplementation(async () => current)
    const { user, router } = renderApp('/rooms/new?type=music', { as: MEMBER })

    expect(screen.getByRole('heading', { level: 1, name: 'Create a music party' })).toBeVisible()
    expect(screen.getByRole('radio', { name: 'Music Party' })).toBeChecked()
    expect(screen.getByLabelText('Room name')).toHaveValue("Asha's music party")
    expect(screen.getByText('Who can control the music?')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Create room' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/music/ABC234'))
    expect(roomApi.create).toHaveBeenCalledWith({
      name: "Asha's music party",
      playbackControl: 'EVERYONE',
      type: 'MUSIC',
      queueControl: 'EVERYONE',
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'Sunday chill' })).toBeVisible()
    expect(main().getByText('Music Room')).toBeVisible()
    expect(main().getByText(/everyone can control the music/i)).toBeVisible()
    // The create answer is the room: no extra request to enter it
    expect(roomApi.join).not.toHaveBeenCalled()
  })

  it('lets the host decide who adds songs, apart from who controls the music', async () => {
    roomApi.create.mockImplementation(async () => current)
    const { user } = renderApp('/rooms/new?type=music', { as: MEMBER })

    const playback = within(screen.getByRole('group', { name: 'Who can control the music?' }))
    const songs = within(screen.getByRole('group', { name: 'Who can add songs?' }))
    expect(songs.getByRole('radio', { name: 'Everyone' })).toBeChecked()
    // A DJ set: everyone suggests songs, the host plays them
    await user.click(playback.getByRole('radio', { name: 'Only me' }))
    await user.click(screen.getByRole('button', { name: 'Create room' }))

    await waitFor(() =>
      expect(roomApi.create).toHaveBeenCalledWith(
        expect.objectContaining({ playbackControl: 'HOST_ONLY', queueControl: 'EVERYONE' }),
      ),
    )
  })

  it('asks who adds songs only for a music party', async () => {
    roomApi.create.mockImplementation(async () => ({ ...current, type: 'VIDEO' }))
    const { user } = renderApp('/rooms/new', { as: MEMBER })

    expect(screen.queryByRole('group', { name: 'Who can add songs?' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Create room' }))

    await waitFor(() => expect(roomApi.create).toHaveBeenCalled())
    expect(roomApi.create.mock.calls[0][0]).not.toHaveProperty('queueControl')
  })

  it('swaps a suggested name when the kind of party changes, but keeps a typed one', async () => {
    const { user } = renderApp('/rooms/new', { as: MEMBER })
    expect(screen.getByRole('radio', { name: 'Video Party' })).toBeChecked()

    await user.click(screen.getByRole('radio', { name: 'Music Party' }))
    expect(screen.getByLabelText('Room name')).toHaveValue("Asha's music party")
    expect(screen.getByRole('heading', { level: 1, name: 'Create a music party' })).toBeVisible()

    await user.clear(screen.getByLabelText('Room name'))
    await user.type(screen.getByLabelText('Room name'), 'Road trip songs')
    await user.click(screen.getByRole('radio', { name: 'Video Party' }))
    expect(screen.getByLabelText('Room name')).toHaveValue('Road trip songs')
    expect(screen.getByText('Who can control the video?')).toBeVisible()
  })
})

describe('joining by code', () => {
  it('opens a music room at its own address from the plain join page', async () => {
    const { user, router } = renderApp('/join', { as: GUEST })

    await user.type(screen.getByLabelText('Room code'), 'abc234')
    await user.click(screen.getByRole('button', { name: 'Join room' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/music/ABC234'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Sunday chill' })).toBeVisible()
  })

  it('says when a music code is not for a video room, and offers to open it', async () => {
    const { user, router } = renderApp('/join?type=video', { as: GUEST })
    expect(screen.getByRole('heading', { level: 1, name: 'Join a watch party' })).toBeVisible()

    await user.type(screen.getByLabelText('Room code'), 'ABC234')
    await user.click(screen.getByRole('button', { name: 'Join room' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That code is for a music room, not a video room.',
    )
    expect(roomApi.join).toHaveBeenCalledWith('ABC234', { type: 'VIDEO' })
    expect(router.state.location.pathname).toBe('/join')

    await user.click(screen.getByRole('button', { name: /open the music room/i }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/music/ABC234'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Sunday chill' })).toBeVisible()
  })

  it('joins music rooms from the music join page', async () => {
    const { user, router } = renderApp('/join?type=music', { as: GUEST })
    expect(screen.getByRole('heading', { level: 1, name: 'Join a music party' })).toBeVisible()

    await user.type(screen.getByLabelText('Room code'), 'ABC234')
    await user.click(screen.getByRole('button', { name: 'Join room' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/music/ABC234'))
    expect(roomApi.join).toHaveBeenCalledWith('ABC234', { type: 'MUSIC' })
  })
})

describe('room addresses', () => {
  it('sends a music room opened at a video address to its own address', async () => {
    const { router } = renderApp('/rooms/abc234', { as: GUEST })

    await waitFor(() => expect(router.state.location.pathname).toBe('/music/ABC234'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Sunday chill' })).toBeVisible()
    // Refused as a video room (so no place was taken as one), then joined as a music room
    expect(roomApi.join.mock.calls).toEqual([
      ['ABC234', { type: 'VIDEO' }],
      ['ABC234', { type: 'MUSIC' }],
    ])
  })

  it('sends a video room opened at a music address to its own address', async () => {
    current = roomOf('VIDEO')
    const { router } = renderApp('/music/ABC234', { as: GUEST })

    await waitFor(() => expect(router.state.location.pathname).toBe('/rooms/ABC234'))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Friday movie night' }),
    ).toBeVisible()
    expect(main().getByText('Video Room')).toBeVisible()
  })

  it('shows the music entry transition while the music room is entered', async () => {
    renderApp('/music/ABC234', { as: GUEST })

    expect(screen.getByRole('status')).toHaveTextContent('Entering Music Room…')
    expect(await screen.findByRole('heading', { level: 1, name: 'Sunday chill' })).toBeVisible()
  })
})

describe('the music room', () => {
  it('shows who is there and invites with a link to the music room', async () => {
    current = roomOf('MUSIC', GUEST)
    const { user } = renderApp('/music/ABC234', { as: GUEST })
    await screen.findByRole('heading', { level: 1, name: 'Sunday chill' })

    // The people are one of the panels beside the player
    await user.click(screen.getByRole('tab', { name: /people/i }))
    expect(main().getByText('2 of 4')).toBeVisible()
    expect(
      main().getByText(/share either one with the friends you want to listen with/i),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Copy link' }))
    expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}/music/ABC234`)
  })

  it('lets the host end the music party for everyone', async () => {
    const { user, router } = renderApp('/music/ABC234', { as: MEMBER })
    await screen.findByRole('heading', { level: 1, name: 'Sunday chill' })

    await user.click(screen.getByRole('button', { name: 'End music party' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    expect(dialog.getByText('End the music party for everyone?')).toBeVisible()
    await user.click(dialog.getByRole('button', { name: 'End music party' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(roomApi.leave).toHaveBeenCalledWith('ABC234')
  })

  it('explains a full music room in music words', async () => {
    roomApi.join.mockRejectedValue(Object.assign(new Error('Room is full'), { status: 409 }))
    renderApp('/music/ABC234', { as: GUEST })

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This room is full' }),
    ).toBeVisible()
    expect(main().getByText(/a music party holds a limited number of people/i)).toBeVisible()
    expect(main().getByRole('link', { name: 'Create a music party' })).toHaveAttribute(
      'href',
      '/rooms/new?type=music',
    )
  })
})
