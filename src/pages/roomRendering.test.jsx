import { act, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { roomApi } from '@/services/api/roomApi'
import { fakeRoomSockets, resetFakeRoomSockets } from '@/test/fakeRoomSocket'
import { fakePlayers, resetFakePlayers } from '@/test/fakeVideoPlayer'
import { GUEST, MEMBER, renderApp } from '@/test/renderApp'
import { splitLinks } from '@/utils/linkify'

// How much of the room page re-renders when something unrelated to it happens. Every chat message
// on screen runs link detection (splitLinks) when it renders, so counting those calls counts
// re-rendered messages.

vi.mock('@/services/api/roomApi')
vi.mock('@/services/websocket/roomSocket', async (original) => {
  const { createFakeRoomSocket } = await import('@/test/fakeRoomSocket')
  return { ...(await original()), createRoomSocket: createFakeRoomSocket }
})
vi.mock('@/services/video/createPlayer', async () => {
  const { createFakePlayer } = await import('@/test/fakeVideoPlayer')
  return { createPlayer: createFakePlayer }
})
vi.mock('@/utils/linkify', async (original) => {
  const real = await original()
  return { ...real, splitLinks: vi.fn(real.splitLinks) }
})

const ROOM_TOPIC = '/topic/rooms/ABC234'
const CHAT_TOPIC = '/topic/rooms/ABC234/chat'
const CHAT = '/app/rooms/ABC234/chat'
const NOON = Date.UTC(2026, 11, 1, 12, 0, 0)
const SOURCE = { type: 'DIRECT_URL', url: 'https://videos.example/film.mp4', title: 'Film' }
const RAVI = { id: 'user-ravi', displayName: 'Ravi', guest: true }

const history = Array.from({ length: 50 }, (_, index) => ({
  id: `message-${index}`,
  senderId: MEMBER.id,
  senderName: MEMBER.displayName,
  text: `Message ${index}, see https://example.com/${index}`,
  sentAt: NOON + index * 1000,
}))

beforeEach(() => {
  resetFakeRoomSockets()
  resetFakePlayers()
  const room = {
    code: 'ABC234',
    name: 'Friday movie night',
    hostId: MEMBER.id,
    hostName: MEMBER.displayName,
    createdAt: '2026-12-01T10:00:00Z',
    playbackControl: 'EVERYONE',
    maxParticipants: 4,
    hostOnline: true,
    participants: [MEMBER, GUEST, RAVI].map(({ id, displayName, guest }) => ({
      id,
      displayName,
      guest,
      joinedAt: '2026-12-01T10:00:00Z',
      online: true,
    })),
    playback: {
      source: SOURCE,
      playing: false,
      positionMs: 0,
      playbackRate: 1,
      updatedAt: NOON,
      version: 1,
      serverTime: NOON,
    },
  }
  roomApi.join.mockResolvedValue(room)
  roomApi.get.mockResolvedValue(room)
})

async function roomWithChat() {
  const view = renderApp('/rooms/ABC234', { as: GUEST })
  await screen.findByRole('heading', { level: 1, name: 'Friday movie night' })
  await waitFor(() => expect(fakeRoomSockets.at(-1)?.connect).toHaveBeenCalled())
  const socket = fakeRoomSockets.at(-1)
  act(() => socket.open())
  await waitFor(() => expect(view.queryClient.isFetching()).toBe(0))
  act(() => socket.emit(CHAT, history))
  await screen.findByText(/Message 49/)
  return socket
}

describe('the room page, while things happen in the room', () => {
  it('does not re-render the chat when someone comes and goes', async () => {
    const socket = await roomWithChat()
    splitLinks.mockClear()

    for (let i = 0; i < 5; i++) {
      act(() =>
        socket.emit(ROOM_TOPIC, {
          type: 'PARTICIPANT_OFFLINE',
          roomCode: 'ABC234',
          participantId: RAVI.id,
        }),
      )
      await waitFor(() => expect(screen.getByText('Away')).toBeInTheDocument()) // the page did change
      act(() =>
        socket.emit(ROOM_TOPIC, {
          type: 'PARTICIPANT_ONLINE',
          roomCode: 'ABC234',
          participantId: RAVI.id,
        }),
      )
      await waitFor(() => expect(screen.queryByText('Away')).not.toBeInTheDocument())
    }

    expect(splitLinks).toHaveBeenCalledTimes(0)
  })

  it('renders only the new message when one arrives', async () => {
    const socket = await roomWithChat()
    splitLinks.mockClear()

    act(() =>
      socket.emit(CHAT_TOPIC, {
        id: 'message-new',
        senderId: MEMBER.id,
        senderName: MEMBER.displayName,
        text: 'One more',
        sentAt: NOON + 60_000,
      }),
    )

    expect(await screen.findByText('One more')).toBeInTheDocument()
    expect(splitLinks).toHaveBeenCalledTimes(1)
  })

  it('keeps one player through presence events and chat messages', async () => {
    const socket = await roomWithChat()
    const players = fakePlayers.length

    act(() =>
      socket.emit(ROOM_TOPIC, {
        type: 'PARTICIPANT_OFFLINE',
        roomCode: 'ABC234',
        participantId: RAVI.id,
      }),
    )
    await waitFor(() => expect(screen.getByText('Away')).toBeInTheDocument())
    act(() =>
      socket.emit(CHAT_TOPIC, {
        id: 'message-other',
        senderId: MEMBER.id,
        senderName: MEMBER.displayName,
        text: 'Still here',
        sentAt: NOON + 61_000,
      }),
    )

    expect(fakePlayers.length).toBe(players)
    expect(fakePlayers.at(-1).destroy).not.toHaveBeenCalled()
  })
})
