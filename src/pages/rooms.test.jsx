import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { roomApi } from '@/services/api/roomApi'
import { GUEST, MEMBER, renderApp } from '@/test/renderApp'

// Creating, joining and leaving rooms over REST. What happens live is in roomLive.test.jsx.

vi.mock('@/services/api/roomApi')
// No real WebSocket in these tests
vi.mock('@/services/websocket/roomSocket', async (original) => {
  const { createFakeRoomSocket } = await import('@/test/fakeRoomSocket')
  return { ...(await original()), createRoomSocket: createFakeRoomSocket }
})

const failure = (status, message = 'failed') => Object.assign(new Error(message), { status })
const person = ({ id, displayName, guest }) => ({
  id,
  displayName,
  guest,
  joinedAt: '2026-12-01T10:00:00Z',
})

/** A room hosted by Asha (MEMBER). */
function roomWith(...others) {
  return {
    code: 'ABC234',
    name: 'Friday movie night',
    hostId: MEMBER.id,
    hostName: MEMBER.displayName,
    createdAt: '2026-12-01T10:00:00Z',
    playbackControl: 'EVERYONE',
    maxParticipants: 4,
    participants: [MEMBER, ...others].map(person),
  }
}

const main = () => within(screen.getByRole('main'))
const participants = () =>
  within(screen.getByRole('region', { name: 'In the room' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent)

// What the backend currently says about the room
let current

beforeEach(() => {
  current = roomWith()
  roomApi.get.mockImplementation(async () => current)
  roomApi.leave.mockResolvedValue()
})

describe('creating a watch party', () => {
  it('suggests a name, creates the room and opens it with the creator as host', async () => {
    roomApi.create.mockResolvedValue(current)
    const { user, router } = renderApp('/rooms/new', { as: MEMBER })

    expect(screen.getByLabelText('Room name')).toHaveValue("Asha's watch party")
    expect(screen.getByRole('radio', { name: 'Everyone' })).toBeChecked()

    await user.clear(screen.getByLabelText('Room name'))
    await user.type(screen.getByLabelText('Room name'), '  Friday movie night ')
    await user.click(screen.getByRole('button', { name: 'Create room' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/rooms/ABC234'))
    expect(roomApi.create).toHaveBeenCalledWith({
      name: 'Friday movie night',
      playbackControl: 'EVERYONE',
      type: 'VIDEO',
    })
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Friday movie night' }),
    ).toBeVisible()
    expect(main().getByText(/hosted by you/i)).toBeVisible()
    expect(participants()).toEqual(['AAshaHostYou'])
    // The create answer is the room: no extra request to enter it
    expect(roomApi.join).not.toHaveBeenCalled()
  })

  it('lets the host keep control of the video', async () => {
    roomApi.create.mockResolvedValue({ ...current, playbackControl: 'HOST_ONLY' })
    const { user } = renderApp('/rooms/new', { as: MEMBER })

    await user.click(screen.getByRole('radio', { name: 'Only me' }))
    await user.click(screen.getByRole('button', { name: 'Create room' }))

    await waitFor(() =>
      expect(roomApi.create).toHaveBeenCalledWith({
        name: "Asha's watch party",
        playbackControl: 'HOST_ONLY',
        type: 'VIDEO',
      }),
    )
    expect(await main().findByText(/only the host controls the video/i)).toBeVisible()
  })

  it('needs a name', async () => {
    const { user } = renderApp('/rooms/new', { as: MEMBER })

    await user.clear(screen.getByLabelText('Room name'))
    await user.click(screen.getByRole('button', { name: 'Create room' }))

    expect(await screen.findByText('Give your room a name')).toBeVisible()
    expect(roomApi.create).not.toHaveBeenCalled()
  })

  it('shows why the room could not be created', async () => {
    roomApi.create.mockRejectedValue(failure(0, "Can't reach the server."))
    const { user, router } = renderApp('/rooms/new', { as: MEMBER })

    await user.click(screen.getByRole('button', { name: 'Create room' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the server.")
    expect(router.state.location.pathname).toBe('/rooms/new')
  })
})

describe('joining with a code', () => {
  it('accepts the code however it is typed and opens the room', async () => {
    current = roomWith(GUEST)
    roomApi.join.mockResolvedValue(current)
    const { user, router } = renderApp('/join', { as: GUEST })

    await user.type(screen.getByLabelText('Room code'), ' abc 234')
    await user.click(screen.getByRole('button', { name: 'Join room' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/rooms/ABC234'))
    expect(roomApi.join).toHaveBeenCalledTimes(1)
    // Plain /join: whichever kind of room the code is for
    expect(roomApi.join).toHaveBeenCalledWith('ABC234', { type: undefined })
    expect(await main().findByText(/hosted by asha/i)).toBeVisible()
  })

  it('fills in the code from an invite address', () => {
    renderApp('/join?code=abc234', { as: GUEST })

    expect(screen.getByLabelText('Room code')).toHaveValue('abc234')
  })

  it('rejects something that cannot be a room code without asking the backend', async () => {
    const { user } = renderApp('/join', { as: GUEST })

    await user.click(screen.getByRole('button', { name: 'Join room' }))
    expect(await screen.findByText('Enter the room code')).toBeVisible()

    await user.type(screen.getByLabelText('Room code'), 'abc')
    await user.click(screen.getByRole('button', { name: 'Join room' }))
    expect(await screen.findByText('Room codes are 6 letters and numbers')).toBeVisible()

    expect(roomApi.join).not.toHaveBeenCalled()
  })

  it.each([
    [404, /couldn't find a room with that code/i],
    [409, /that room is full/i],
  ])('explains a %i from the backend', async (status, message) => {
    roomApi.join.mockRejectedValue(failure(status))
    const { user, router } = renderApp('/join', { as: GUEST })

    await user.type(screen.getByLabelText('Room code'), 'ABC234')
    await user.click(screen.getByRole('button', { name: 'Join room' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(router.state.location.pathname).toBe('/join')
  })
})

describe('the room page', () => {
  it('lets someone in through an invite link and shows who is there', async () => {
    current = roomWith(GUEST)
    roomApi.join.mockResolvedValue(current)

    renderApp('/rooms/abc234', { as: GUEST })

    expect(screen.getByRole('status')).toHaveTextContent('Entering Video Room…')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Friday movie night' }),
    ).toBeVisible()
    // Opened as a video room: a music room with this code would not be joined
    expect(roomApi.join).toHaveBeenCalledWith('ABC234', { type: 'VIDEO' })
    expect(main().getByText(/everyone can control the video/i)).toBeVisible()
    expect(main().getByText('2 of 4')).toBeVisible()
    expect(participants()).toEqual(['AAshaHost', 'GGitaYouGuest'])
  })

  it.each([
    [404, "We couldn't find that room"],
    [409, 'This room is full'],
  ])('explains a %i when the room cannot be entered', async (status, title) => {
    roomApi.join.mockRejectedValue(failure(status))

    renderApp('/rooms/ABC234', { as: GUEST })

    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeVisible()
  })

  it('does not ask the backend about an address that cannot be a room', () => {
    renderApp('/rooms/not-a-code', { as: GUEST })

    expect(
      screen.getByRole('heading', { level: 1, name: "We couldn't find that room" }),
    ).toBeVisible()
    expect(roomApi.join).not.toHaveBeenCalled()
  })

  it('copies the room code and an invite link', async () => {
    roomApi.join.mockResolvedValue(current)
    const { user } = renderApp('/rooms/ABC234', { as: MEMBER })
    await screen.findByRole('heading', { level: 1, name: 'Friday movie night' })

    await user.click(screen.getByRole('button', { name: 'Copy code' }))
    expect(await navigator.clipboard.readText()).toBe('ABC234')
    expect(await screen.findByRole('button', { name: 'Code copied' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Copy link' }))
    expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}/rooms/ABC234`)
  })
})

describe('leaving', () => {
  it('takes a participant out of the room and back home, without joining again', async () => {
    current = roomWith(GUEST)
    roomApi.join.mockResolvedValue(current)
    const { user, router } = renderApp('/rooms/ABC234', { as: GUEST })
    await screen.findByRole('heading', { level: 1, name: 'Friday movie night' })

    await user.click(screen.getByRole('button', { name: 'Leave room' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(roomApi.leave).toHaveBeenCalledWith('ABC234')
    expect(roomApi.join).toHaveBeenCalledTimes(1)
  })

  it('joins again when someone comes back to a room they left', async () => {
    current = roomWith(GUEST)
    roomApi.join.mockResolvedValue(current)
    const { user, router } = renderApp('/rooms/ABC234', { as: GUEST })
    await screen.findByRole('heading', { level: 1, name: 'Friday movie night' })
    await user.click(screen.getByRole('button', { name: 'Leave room' }))
    // Back on the home page, as a person would be before following the link again
    await screen.findByRole('heading', { level: 1, name: /movies and music, perfectly in sync/i })

    await router.navigate('/rooms/ABC234')

    await waitFor(() => expect(roomApi.join).toHaveBeenCalledTimes(2))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Friday movie night' }),
    ).toBeVisible()
  })

  it('asks the host to confirm, because it ends the party for everyone', async () => {
    roomApi.join.mockResolvedValue(current)
    const { user, router } = renderApp('/rooms/ABC234', { as: MEMBER })
    await screen.findByRole('heading', { level: 1, name: 'Friday movie night' })

    await user.click(screen.getByRole('button', { name: 'End watch party' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    expect(dialog.getByText(/everyone in it is removed/i)).toBeVisible()

    await user.click(dialog.getByRole('button', { name: 'Stay' }))
    expect(roomApi.leave).not.toHaveBeenCalled()
    expect(router.state.location.pathname).toBe('/rooms/ABC234')

    await user.click(screen.getByRole('button', { name: 'End watch party' }))
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'End watch party',
      }),
    )

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(roomApi.leave).toHaveBeenCalledWith('ABC234')
  })

  it('still goes home when the room was already gone', async () => {
    current = roomWith(GUEST)
    roomApi.join.mockResolvedValue(current)
    roomApi.leave.mockRejectedValue(failure(404))
    const { user, router } = renderApp('/rooms/ABC234', { as: GUEST })
    await screen.findByRole('heading', { level: 1, name: 'Friday movie night' })

    await user.click(screen.getByRole('button', { name: 'Leave room' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })

  it('stays in the room and explains when leaving fails', async () => {
    current = roomWith(GUEST)
    roomApi.join.mockResolvedValue(current)
    roomApi.leave.mockRejectedValue(failure(0, "Can't reach the server."))
    const { user, router } = renderApp('/rooms/ABC234', { as: GUEST })
    await screen.findByRole('heading', { level: 1, name: 'Friday movie night' })

    await user.click(screen.getByRole('button', { name: 'Leave room' }))

    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the server.")
    expect(router.state.location.pathname).toBe('/rooms/ABC234')
  })
})
