import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { roomApi } from '@/services/api/roomApi'
import { fakeRoomSockets, resetFakeRoomSockets } from '@/test/fakeRoomSocket'
import { fakePlayers, resetFakePlayers } from '@/test/fakeVideoPlayer'
import { GUEST, MEMBER, renderApp } from '@/test/renderApp'

// The chat on the room page, over the room's live connection.

vi.mock('@/services/api/roomApi')
vi.mock('@/services/websocket/roomSocket', async (original) => {
  const { createFakeRoomSocket } = await import('@/test/fakeRoomSocket')
  return { ...(await original()), createRoomSocket: createFakeRoomSocket }
})
vi.mock('@/services/video/createPlayer', async () => {
  const { createFakePlayer } = await import('@/test/fakeVideoPlayer')
  return { createPlayer: createFakePlayer }
})

const CHAT_TOPIC = '/topic/rooms/ABC234/chat'
const CHAT = '/app/rooms/ABC234/chat' // send here; subscribing to it is answered with the history
const NOON = Date.UTC(2026, 11, 1, 12, 0, 0)

let counter
/** A chat message as the backend sends it. */
function message(text, from = MEMBER) {
  counter += 1
  return {
    id: `message-${counter}`,
    senderId: from.id,
    senderName: from.displayName,
    text,
    sentAt: NOON + counter * 1000,
  }
}

/** A room hosted by Asha (MEMBER), with Gita (GUEST) in it. */
function room(extra = {}) {
  return {
    code: 'ABC234',
    name: 'Friday movie night',
    hostId: MEMBER.id,
    hostName: MEMBER.displayName,
    createdAt: '2026-12-01T10:00:00Z',
    playbackControl: 'EVERYONE',
    maxParticipants: 4,
    participants: [MEMBER, GUEST].map(({ id, displayName, guest }) => ({
      id,
      displayName,
      guest,
      joinedAt: '2026-12-01T10:00:00Z',
    })),
    ...extra,
  }
}

let current

beforeEach(() => {
  resetFakeRoomSockets()
  resetFakePlayers()
  counter = 0
  current = room()
  roomApi.join.mockImplementation(async () => current)
  roomApi.get.mockImplementation(async () => current)
  roomApi.leave.mockResolvedValue()
})

afterEach(() => {
  vi.useRealTimers()
})

/**
 * Opens the room page as Gita with a live connection. `history`: what the room said before
 * (false: the backend has not answered with it yet).
 */
async function enterRoom({ history = [], viewer = GUEST } = {}) {
  const view = renderApp('/rooms/ABC234', { as: viewer })
  await screen.findByRole('heading', { level: 1, name: 'Friday movie night' })
  await waitFor(() => expect(fakeRoomSockets.at(-1)?.connect).toHaveBeenCalled())
  const socket = fakeRoomSockets.at(-1)
  act(() => socket.open())
  await waitFor(() => expect(roomApi.get).toHaveBeenCalled())
  await waitFor(() => expect(view.queryClient.isFetching()).toBe(0))
  if (history) {
    act(() => socket.emit(CHAT, history))
  }
  return { ...view, socket }
}

const chat = () => within(screen.getByRole('region', { name: 'Chat' }))
const box = () => chat().getByRole('textbox', { name: 'Message' })
const lines = () =>
  chat()
    .queryAllByRole('listitem')
    .map((item) => item.textContent)
const says = (socket, one) => act(() => socket.emit(CHAT_TOPIC, one))
const sentMessages = (socket) =>
  socket.sent.filter(({ destination }) => destination === CHAT).map(({ body }) => body)

describe('the conversation', () => {
  it('is loading until the backend has answered with the history', async () => {
    const { socket } = await enterRoom({ history: false })

    expect(chat().getByText('Loading messages…')).toBeVisible()
    expect(socket.listenerCount(CHAT)).toBe(1) // asked for it
    expect(socket.listenerCount(CHAT_TOPIC)).toBe(1)
  })

  it('invites the first message when nobody has said anything', async () => {
    await enterRoom()

    expect(chat().getByText('No messages yet. Say hello to the room.')).toBeVisible()
  })

  it('shows what was said before this viewer joined', async () => {
    await enterRoom({ history: [message('welcome!'), message('starting at nine')] })

    expect(lines()).toHaveLength(2)
    expect(chat().getByText('welcome!')).toBeVisible()
    expect(chat().getByText('starting at nine')).toBeVisible()
    expect(chat().getByText('Asha')).toBeVisible()
    expect(chat().getByText('Host')).toBeVisible()
  })

  it('shows messages the moment they are said', async () => {
    const { socket } = await enterRoom({ history: [message('welcome!')] })

    says(socket, message('popcorn is ready'))

    expect(chat().getByText('popcorn is ready')).toBeVisible()
    expect(lines()).toHaveLength(2)
  })
})

describe('sending a message', () => {
  it('sends it over the connection, and shows it as sending until the room shows it back', async () => {
    const { user, socket } = await enterRoom()

    await user.type(box(), 'hello everyone{Enter}')

    expect(sentMessages(socket)).toEqual([{ text: 'hello everyone' }])
    expect(box()).toHaveValue('')
    expect(chat().getByText('hello everyone')).toBeVisible()
    expect(chat().getByText('Sending…')).toBeVisible()

    says(socket, message('hello everyone', GUEST))

    expect(chat().queryByText('Sending…')).not.toBeInTheDocument()
    expect(chat().getAllByText('hello everyone')).toHaveLength(1) // once, not twice
    expect(chat().getByText('You')).toBeVisible()
  })

  it('sends the message without the spaces around it', async () => {
    const { user, socket } = await enterRoom()

    await user.type(box(), '   hi   {Enter}')

    expect(sentMessages(socket)).toEqual([{ text: 'hi' }])
  })

  it("shows the backend's reason when it refuses a message, and lets it be removed", async () => {
    const { user, socket } = await enterRoom()
    await user.type(box(), 'hello{Enter}')

    act(() => socket.refuse('text: Message cannot be empty'))

    expect(chat().getByRole('alert')).toHaveTextContent('Message cannot be empty')
    expect(chat().queryByText('Sending…')).not.toBeInTheDocument()

    await user.click(chat().getByRole('button', { name: 'Remove' }))
    expect(lines()).toHaveLength(0)
  })

  it('lets a message that did not get through be sent again', async () => {
    const { user, socket } = await enterRoom()
    await user.type(box(), 'hello{Enter}')
    act(() => socket.refuse('The message could not be processed'))

    await user.click(chat().getByRole('button', { name: 'Try again' }))

    expect(sentMessages(socket)).toEqual([{ text: 'hello' }, { text: 'hello' }])
    expect(chat().getByText('Sending…')).toBeVisible()

    says(socket, message('hello', GUEST))
    expect(lines()).toHaveLength(1)
    expect(chat().queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says a message was not delivered when nothing comes back for it', async () => {
    const { socket } = await enterRoom()
    vi.useFakeTimers()

    fireEvent.change(box(), { target: { value: 'anyone there?' } })
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(sentMessages(socket)).toHaveLength(1)

    act(() => vi.advanceTimersByTime(7_000))
    expect(chat().getByText('Sending…')).toBeVisible()

    act(() => vi.advanceTimersByTime(1_500))
    expect(chat().getByRole('alert')).toHaveTextContent(
      'Not delivered. Check your connection and try again.',
    )
  })
})

describe('without a connection', () => {
  it('keeps what is being written, and sends again once the connection is back', async () => {
    const { user, socket } = await enterRoom()
    await user.type(box(), 'are you all')

    act(() => socket.drop())

    expect(chat().getByRole('button', { name: 'Send message' })).toBeDisabled()
    expect(chat().getByText(/Not connected: you can send again/)).toBeVisible()
    await user.type(box(), ' there?{Enter}')
    expect(sentMessages(socket)).toEqual([])
    expect(box()).toHaveValue('are you all there?')

    act(() => socket.open())
    await user.type(box(), '{Enter}')

    expect(sentMessages(socket)).toEqual([{ text: 'are you all there?' }])
  })

  it('catches up on what was said in the meantime, without repeating anything', async () => {
    const before = message('before')
    const { socket } = await enterRoom({ history: [before] })
    act(() => socket.drop())

    act(() => socket.open())
    act(() => socket.emit(CHAT, [before, message('you missed this'), message('and this')]))

    expect(lines()).toHaveLength(3)
    expect(chat().getAllByText('before')).toHaveLength(1)
    expect(chat().getByText('you missed this')).toBeVisible()
  })
})

describe('next to the video', () => {
  const FILM = { type: 'DIRECT_URL', url: 'https://cdn.example.com/film.mp4', title: 'Film' }

  beforeEach(() => {
    current = room({
      playback: {
        source: FILM,
        playing: false,
        positionMs: 0,
        playbackRate: 1,
        updatedAt: NOON,
        version: 1,
        serverTime: NOON,
      },
    })
  })

  it('a refused chat message is a matter for the chat, not for the player', async () => {
    const { user, socket } = await enterRoom()
    fakePlayers.at(-1).ready()
    await user.click(screen.getByRole('button', { name: 'Play' }))
    await user.type(box(), 'hello{Enter}')

    act(() => socket.refuse('text: Message cannot be empty'))

    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(chat().getByRole('alert')).toHaveTextContent('Message cannot be empty')
    expect(fakePlayers.at(-1).status).toBe('playing') // playback carried on
  })

  it('a refused playback command is a matter for the player, not for the chat', async () => {
    const { user, socket } = await enterRoom()
    fakePlayers.at(-1).ready()
    await user.type(box(), 'hello{Enter}')
    await user.click(screen.getByRole('button', { name: 'Play' }))

    act(() => socket.refuse('Only the host can control playback in this room'))

    expect(chat().queryByRole('alert')).not.toBeInTheDocument()
    expect(chat().getByText('Sending…')).toBeVisible()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Only the host can control playback in this room',
    )
  })

  it('typing in the chat never controls the video', async () => {
    const { user, socket } = await enterRoom()
    const player = fakePlayers.at(-1)
    player.ready()

    await user.type(box(), 'k m f ok{Enter}')

    expect(player.play).not.toHaveBeenCalled()
    expect(player.setMuted).not.toHaveBeenCalled()
    expect(sentMessages(socket)).toEqual([{ text: 'k m f ok' }])
  })
})

describe('leaving', () => {
  it('stops listening to the chat', async () => {
    const { socket, router } = await enterRoom()

    await act(() => router.navigate('/'))

    expect(socket.listenerCount(CHAT_TOPIC)).toBe(0)
    expect(socket.listenerCount(CHAT)).toBe(0)
  })
})
