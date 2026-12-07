import { act, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { roomApi } from '@/services/api/roomApi'
import { fakeRoomSockets, resetFakeRoomSockets } from '@/test/fakeRoomSocket'
import { GUEST, MEMBER, renderApp } from '@/test/renderApp'

// What the room page does with its live connection: room events and connection changes.

vi.mock('@/services/api/roomApi')
vi.mock('@/services/websocket/roomSocket', async (original) => {
  const { createFakeRoomSocket } = await import('@/test/fakeRoomSocket')
  return { ...(await original()), createRoomSocket: createFakeRoomSocket }
})

const TOPIC = '/topic/rooms/ABC234'
const failure = (status, message = 'failed') => Object.assign(new Error(message), { status })
const person = ({ id, displayName, guest }) => ({
  id,
  displayName,
  guest,
  joinedAt: '2026-12-01T10:00:00Z',
})
const RAVI = { id: 'user-2', displayName: 'Ravi', guest: false }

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

let current

beforeEach(() => {
  resetFakeRoomSockets()
  current = roomWith(GUEST)
  roomApi.join.mockImplementation(async () => current)
  roomApi.get.mockImplementation(async () => current)
  roomApi.leave.mockResolvedValue()
})

/** Opens the room page as `viewer` and returns the page's socket once it has asked to connect. */
async function enterRoom(viewer = GUEST) {
  const view = renderApp('/rooms/ABC234', { as: viewer })
  await screen.findByRole('heading', { level: 1, name: 'Friday movie night' })
  await waitFor(() => expect(fakeRoomSockets.at(-1)?.connect).toHaveBeenCalled())
  return { ...view, socket: fakeRoomSockets.at(-1) }
}

const emit = (socket, event) => act(() => socket.emit(TOPIC, event))

/** Opens the room page, establishes the connection and waits until the page has caught up. */
async function enterLiveRoom(viewer = GUEST) {
  const view = await enterRoom(viewer)
  act(() => view.socket.open())
  await waitFor(() => expect(roomApi.get).toHaveBeenCalled())
  await waitFor(() => expect(view.queryClient.isFetching()).toBe(0))
  return view
}

describe('connecting', () => {
  it('opens one connection for the room after entering it, and shows when it is live', async () => {
    const { socket } = await enterRoom()

    expect(fakeRoomSockets).toHaveLength(1)
    expect(socket.code).toBe('ABC234')
    expect(socket.listenerCount(TOPIC)).toBe(1)
    expect(main().getByText('Connecting…')).toBeVisible()

    act(() => socket.open())

    expect(main().getByText('Live')).toBeVisible()
  })

  it('does not connect to a room that could not be entered', async () => {
    roomApi.join.mockRejectedValue(failure(409))

    renderApp('/rooms/ABC234', { as: GUEST })
    await screen.findByRole('heading', { level: 1, name: 'This room is full' })

    expect(fakeRoomSockets).toHaveLength(0)
  })

  it('catches up on the room each time the connection is established', async () => {
    const { socket } = await enterRoom()
    expect(roomApi.get).not.toHaveBeenCalled()

    // Ravi joined while we were connecting; no event reached us
    current = roomWith(GUEST, RAVI)
    act(() => socket.open())

    await waitFor(() => expect(participants()).toEqual(['AAshaHost', 'GGitaYouGuest', 'RRavi']))
    expect(roomApi.join).toHaveBeenCalledTimes(1) // catching up never joins again
  })

  it('closes the connection when the page is left', async () => {
    const { socket, router } = await enterRoom()
    act(() => socket.open())

    await act(() => router.navigate('/'))

    expect(socket.disconnect).toHaveBeenCalledTimes(1)
    expect(socket.listenerCount(TOPIC)).toBe(0)
  })
})

describe('people coming and going', () => {
  it('shows someone the moment they join, and removes them when they leave', async () => {
    const { socket } = await enterLiveRoom()

    await emit(socket, {
      type: 'PARTICIPANT_JOINED',
      roomCode: 'ABC234',
      participant: person(RAVI),
    })

    await waitFor(() => expect(participants()).toEqual(['AAshaHost', 'GGitaYouGuest', 'RRavi']))
    expect(main().getByText('3 of 4')).toBeVisible()

    await emit(socket, { type: 'PARTICIPANT_LEFT', roomCode: 'ABC234', participantId: RAVI.id })

    await waitFor(() => expect(participants()).toEqual(['AAshaHost', 'GGitaYouGuest']))
    expect(main().getByText('2 of 4')).toBeVisible()
    // Events alone did this: no extra requests
    expect(roomApi.get).toHaveBeenCalledTimes(1)
  })

  it('never lists someone twice when an event repeats', async () => {
    const { socket } = await enterLiveRoom()
    const joined = { type: 'PARTICIPANT_JOINED', roomCode: 'ABC234', participant: person(RAVI) }

    await emit(socket, joined)
    await emit(socket, joined)

    await waitFor(() => expect(participants()).toEqual(['AAshaHost', 'GGitaYouGuest', 'RRavi']))
  })

  it('keeps an event that arrives while it is still catching up', async () => {
    const { socket } = await enterRoom()
    // The catch-up request is slow, and was answered before Ravi joined
    let answerLate
    roomApi.get.mockImplementationOnce(() => new Promise((resolve) => (answerLate = resolve)))
    act(() => socket.open())
    await waitFor(() => expect(roomApi.get).toHaveBeenCalledTimes(1))

    current = roomWith(GUEST, RAVI)
    await emit(socket, {
      type: 'PARTICIPANT_JOINED',
      roomCode: 'ABC234',
      participant: person(RAVI),
    })
    await act(async () => answerLate(roomWith(GUEST)))

    // The outdated answer is discarded; a second request confirms the event
    await waitFor(() => expect(roomApi.get).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(participants()).toEqual(['AAshaHost', 'GGitaYouGuest', 'RRavi']))
  })
})

describe('the host going away', () => {
  const offline = {
    type: 'HOST_OFFLINE',
    roomCode: 'ABC234',
    timestamp: '2026-12-01T10:00:00.000Z',
    hostGraceDeadline: '2026-12-01T10:00:30.000Z',
  }

  it('warns with a countdown, and clears the warning when the host is back', async () => {
    const { socket } = await enterRoom()
    act(() => socket.open())

    await emit(socket, offline)

    const notice = main().getByRole('status')
    expect(notice).toHaveTextContent('The host has disconnected.')
    expect(notice).toHaveTextContent(/ends in 0:(30|29) unless they come back/)

    await emit(socket, { type: 'HOST_ONLINE', roomCode: 'ABC234' })

    expect(main().queryByText('The host has disconnected.')).not.toBeInTheDocument()
  })

  it('counts down', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { socket } = await enterRoom()
      act(() => socket.open())
      await emit(socket, offline)

      await act(() => vi.advanceTimersByTimeAsync(10_000))

      expect(main().getByRole('status')).toHaveTextContent(/ends in 0:(20|19) unless/)
    } finally {
      vi.useRealTimers()
    }
  })

  it('forgets an old warning after reconnecting, since the host may have returned meanwhile', async () => {
    const { socket } = await enterRoom()
    act(() => socket.open())
    await emit(socket, offline)

    act(() => socket.drop())
    act(() => socket.open())

    await waitFor(() =>
      expect(main().queryByText('The host has disconnected.')).not.toBeInTheDocument(),
    )
  })
})

describe('losing the connection', () => {
  it('tells a participant that it is reconnecting, then that it is live again', async () => {
    const { socket } = await enterRoom(GUEST)
    act(() => socket.open())

    act(() => socket.drop())

    expect(main().getByRole('status')).toHaveTextContent('Connection lost. Reconnecting…')
    expect(main().getByRole('status')).toHaveTextContent('You will see the latest again')
    // The room stays on screen meanwhile
    expect(participants()).toEqual(['AAshaHost', 'GGitaYouGuest'])

    act(() => socket.open())

    await waitFor(() => expect(main().queryByRole('status')).not.toBeInTheDocument())
    expect(main().getByText('Live')).toBeVisible()
  })

  it('keeps the room on screen when asking for its details after reconnecting fails', async () => {
    const { socket, queryClient } = await enterLiveRoom(GUEST)
    act(() => socket.drop())
    roomApi.get.mockRejectedValue(Object.assign(new Error("Can't reach the server"), { status: 0 }))

    act(() => socket.open()) // the catch-up request fails (and its retries)

    await waitFor(() => expect(roomApi.get.mock.calls.length).toBeGreaterThanOrEqual(3), {
      timeout: 10_000,
    })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 10_000 })
    expect(screen.queryByText("We couldn't open this room")).not.toBeInTheDocument()
    expect(participants()).toEqual(['AAshaHost', 'GGitaYouGuest'])
  }, 15_000)

  it('tells the host what is at stake', async () => {
    const { socket } = await enterRoom(MEMBER)
    act(() => socket.open())

    act(() => socket.drop())

    expect(main().getByRole('status')).toHaveTextContent(
      'You are the host: if you stay disconnected, the watch party ends for everyone.',
    )
  })
})

describe('the watch party ending', () => {
  it.each([
    ['HOST_LEFT', 'The host ended the watch party.'],
    ['HOST_TIMEOUT', 'The host was disconnected for too long, so the room closed.'],
  ])('explains %s', async (reason, message) => {
    const { socket } = await enterRoom()
    act(() => socket.open())

    await emit(socket, { type: 'ROOM_CLOSED', roomCode: 'ABC234', reason })
    // The server then closes the socket; that must not replace the specific reason
    act(() => socket.end('room-closed'))

    expect(
      screen.getByRole('heading', { level: 1, name: 'This watch party has ended' }),
    ).toBeVisible()
    expect(main().getByText(message)).toBeVisible()
    expect(main().getByRole('link', { name: 'Create a watch party' })).toHaveAttribute(
      'href',
      '/rooms/new',
    )
  })

  it('still says the party ended when only the closed connection tells us', async () => {
    const { socket } = await enterRoom()
    act(() => socket.open())

    act(() => socket.end('room-closed'))

    expect(
      screen.getByRole('heading', { level: 1, name: 'This watch party has ended' }),
    ).toBeVisible()
    expect(main().getByText('The host closed the room, or was away for too long.')).toBeVisible()
  })

  it('notices on reconnecting that the room closed in the meantime', async () => {
    const { socket } = await enterRoom()
    act(() => socket.open())
    act(() => socket.drop())

    roomApi.get.mockRejectedValue(failure(404))
    act(() => socket.open())

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This watch party has ended' }),
    ).toBeVisible()
  })

  it('explains no longer being in the room, and offers the way back in', async () => {
    const { socket } = await enterRoom()
    act(() => socket.open())

    // Left in another tab, or removed after being disconnected for too long
    act(() => socket.end('left'))

    expect(
      screen.getByRole('heading', { level: 1, name: 'You are no longer in this room' }),
    ).toBeVisible()
    expect(main().getByText(/disconnected for too long and your place was given up/)).toBeVisible()
    expect(main().getByRole('button', { name: 'Rejoin the room' })).toBeVisible()
    expect(main().getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/')
  })
})

describe('leaving while connected', () => {
  it('goes home without flashing "the party has ended" at the person who leaves', async () => {
    let finishLeaving
    roomApi.leave.mockImplementation(() => new Promise((resolve) => (finishLeaving = resolve)))
    const { socket, user, router } = await enterRoom(GUEST)
    act(() => socket.open())

    await user.click(screen.getByRole('button', { name: 'Leave room' }))
    // The server reacts to the leave by closing this connection, before the request returns
    act(() => socket.end('left'))

    expect(screen.getByRole('status')).toHaveTextContent('Leaving the room')
    expect(screen.queryByText('This watch party has ended')).not.toBeInTheDocument()

    await act(async () => finishLeaving())

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(socket.disconnect).toHaveBeenCalled()
  })
})

describe('who is connected', () => {
  const withRavi = (online) => {
    const room = roomWith(GUEST, RAVI)
    room.participants = room.participants.map((participant) =>
      participant.id === RAVI.id ? { ...participant, online } : { ...participant, online: true },
    )
    return room
  }

  it('marks someone who is in the room but not connected as away', async () => {
    current = withRavi(false)

    await enterLiveRoom()

    await waitFor(() => expect(participants()).toEqual(['AAshaHost', 'GGitaYouGuest', 'RRaviAway']))
  })

  it('shows people going away and coming back, as it happens', async () => {
    current = withRavi(true)
    const { socket } = await enterLiveRoom()
    await waitFor(() => expect(participants()).toEqual(['AAshaHost', 'GGitaYouGuest', 'RRavi']))

    await emit(socket, { type: 'PARTICIPANT_OFFLINE', roomCode: 'ABC234', participantId: RAVI.id })
    await waitFor(() => expect(participants()).toEqual(['AAshaHost', 'GGitaYouGuest', 'RRaviAway']))

    await emit(socket, { type: 'PARTICIPANT_ONLINE', roomCode: 'ABC234', participantId: RAVI.id })
    await waitFor(() => expect(participants()).toEqual(['AAshaHost', 'GGitaYouGuest', 'RRavi']))
  })

  it('removes someone the backend removed for staying away too long', async () => {
    current = withRavi(false)
    const { socket } = await enterLiveRoom()

    await emit(socket, { type: 'PARTICIPANT_LEFT', roomCode: 'ABC234', participantId: RAVI.id })

    await waitFor(() => expect(participants()).toEqual(['AAshaHost', 'GGitaYouGuest']))
    expect(main().getByText('2 of 4')).toBeVisible() // their place is free again
  })

  it('never shows the viewer as away: they are looking at the page', async () => {
    current = roomWith(GUEST)
    current.participants = current.participants.map((participant) => ({
      ...participant,
      online: participant.id !== GUEST.id, // the answer was written a moment before they connected
    }))

    await enterLiveRoom()

    await waitFor(() => expect(participants()).toEqual(['AAshaHost', 'GGitaYouGuest']))
  })

  it('shows nobody as away when the backend does not say who is connected', async () => {
    current = roomWith(GUEST, RAVI) // an answer without "online"

    await enterLiveRoom()

    expect(participants()).toEqual(['AAshaHost', 'GGitaYouGuest', 'RRavi'])
  })
})

describe('joining or reconnecting while the host is away', () => {
  // The server's clock, on purpose nowhere near this device's: the deadline must be measured
  // against the server's own "now", not against Date.now()
  const SERVER_NOW = Date.UTC(2031, 5, 1, 12, 0, 0)

  const hostAwayFor = (seconds) => ({
    ...roomWith(GUEST),
    hostOnline: false,
    hostGraceDeadline: new Date(SERVER_NOW + seconds * 1000).toISOString(),
    playback: {
      playing: false,
      positionMs: 0,
      playbackRate: 1,
      version: 0,
      serverTime: SERVER_NOW,
    },
  })
  const hostHere = () => ({ ...roomWith(GUEST), hostOnline: true })

  it('warns straight away, with the time that is left', async () => {
    current = hostAwayFor(20)

    await enterLiveRoom()

    const notice = await main().findByRole('status')
    expect(notice).toHaveTextContent('The host has disconnected.')
    expect(notice).toHaveTextContent(/ends in 0:(20|19) unless they come back/)
  })

  it('does not warn when the host is there', async () => {
    current = hostHere()

    await enterLiveRoom()

    expect(main().queryByText('The host has disconnected.')).not.toBeInTheDocument()
  })

  it('never tells the host that the host has disconnected', async () => {
    current = hostAwayFor(20) // the answer was written before their own connection opened

    await enterLiveRoom(MEMBER)

    expect(main().queryByText('The host has disconnected.')).not.toBeInTheDocument()
  })

  it('learns after reconnecting that the host left in the meantime', async () => {
    current = hostHere()
    const { socket } = await enterLiveRoom()
    act(() => socket.drop())

    current = hostAwayFor(12) // happened while this page was disconnected: no event reached it
    act(() => socket.open())

    expect(await main().findByText('The host has disconnected.')).toBeVisible()
    expect(main().getByRole('status')).toHaveTextContent(/ends in 0:(12|11) unless/)
  })

  it('learns after reconnecting that the host is back', async () => {
    current = hostHere()
    const { socket } = await enterLiveRoom()
    await emit(socket, {
      type: 'HOST_OFFLINE',
      roomCode: 'ABC234',
      timestamp: '2026-12-01T10:00:00.000Z',
      hostGraceDeadline: '2026-12-01T10:00:30.000Z',
    })
    expect(main().getByText('The host has disconnected.')).toBeVisible()
    act(() => socket.drop())

    act(() => socket.open()) // the host returned meanwhile: the details say so

    await waitFor(() =>
      expect(main().queryByText('The host has disconnected.')).not.toBeInTheDocument(),
    )
  })

  it('believes an event over an answer that was already on its way when the event came', async () => {
    const { socket } = await enterRoom()
    let answer
    roomApi.get.mockImplementation(() => new Promise((resolve) => (answer = resolve)))
    act(() => socket.open())
    await waitFor(() => expect(answer).toBeDefined())

    // The answer was written while the host was away; then the host came back
    await emit(socket, { type: 'HOST_ONLINE', roomCode: 'ABC234' })
    await act(async () => answer(hostAwayFor(20)))

    expect(main().queryByText('The host has disconnected.')).not.toBeInTheDocument()
  })
})
