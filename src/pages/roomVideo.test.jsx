import { act, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { roomApi } from '@/services/api/roomApi'
import { fakeRoomSockets, resetFakeRoomSockets } from '@/test/fakeRoomSocket'
import { fakePlayers, resetFakePlayers } from '@/test/fakeVideoPlayer'
import { GUEST, MEMBER, renderApp } from '@/test/renderApp'

// The video area of the room page: what the room watches, and choosing it.

vi.mock('@/services/api/roomApi')
vi.mock('@/services/websocket/roomSocket', async (original) => {
  const { createFakeRoomSocket } = await import('@/test/fakeRoomSocket')
  return { ...(await original()), createRoomSocket: createFakeRoomSocket }
})
vi.mock('@/services/video/createPlayer', async () => {
  const { createFakePlayer } = await import('@/test/fakeVideoPlayer')
  return { createPlayer: createFakePlayer }
})

const PLAYBACK_TOPIC = '/topic/rooms/ABC234/playback'
const FILM = {
  type: 'DIRECT_URL',
  url: 'https://cdn.example.com/film.mp4',
  title: 'Big Buck Bunny',
}
const CLIP = { type: 'YOUTUBE', url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' }
const UPLOAD = {
  type: 'UPLOAD',
  url: '/api/rooms/ABC234/video/file/6f1c1f0e',
  title: 'Holiday trip',
}

const playback = (source, version = 1, extra = {}) => ({
  source,
  playing: false,
  positionMs: 0,
  playbackRate: 1,
  updatedAt: 1_796_119_200_000,
  version,
  serverTime: 1_796_119_200_000,
  ...extra,
})

/** A room hosted by Asha (MEMBER), with Gita (GUEST) in it. */
function room({ playbackControl = 'EVERYONE', playback: state } = {}) {
  return {
    code: 'ABC234',
    name: 'Friday movie night',
    hostId: MEMBER.id,
    hostName: MEMBER.displayName,
    createdAt: '2026-12-01T10:00:00Z',
    playbackControl,
    maxParticipants: 4,
    participants: [MEMBER, GUEST].map(({ id, displayName, guest }) => ({
      id,
      displayName,
      guest,
      joinedAt: '2026-12-01T10:00:00Z',
    })),
    playback: state ?? playback(null, 0),
  }
}

let current

beforeEach(() => {
  resetFakeRoomSockets()
  resetFakePlayers()
  current = room()
  roomApi.join.mockImplementation(async () => current)
  roomApi.get.mockImplementation(async () => current)
  roomApi.leave.mockResolvedValue()
})

/** Opens the room page with a live connection and waits until it has caught up. */
async function enterRoom(viewer = GUEST) {
  const view = renderApp('/rooms/ABC234', { as: viewer })
  await screen.findByRole('heading', { level: 1, name: 'Friday movie night' })
  await waitFor(() => expect(fakeRoomSockets.at(-1)?.connect).toHaveBeenCalled())
  const socket = fakeRoomSockets.at(-1)
  act(() => socket.open())
  await waitFor(() => expect(roomApi.get).toHaveBeenCalled())
  await waitFor(() => expect(view.queryClient.isFetching()).toBe(0))
  return { ...view, socket }
}

const announce = (socket, state) => act(() => socket.emit(PLAYBACK_TOPIC, state))
const player = (name = /Video player/) => screen.findByRole('region', { name })

describe('a room with no video yet', () => {
  it('lets someone who may control playback choose one', async () => {
    await enterRoom(GUEST)

    expect(screen.getByRole('heading', { name: 'Choose something to watch' })).toBeVisible()
    expect(screen.getByLabelText('Video link')).toBeVisible()
    expect(fakePlayers).toHaveLength(0)
  })

  it('asks a guest to wait when only the host controls the video', async () => {
    current = room({ playbackControl: 'HOST_ONLY' })

    await enterRoom(GUEST)

    expect(
      screen.getByRole('heading', { name: 'Waiting for the host to choose a video' }),
    ).toBeVisible()
    expect(screen.queryByLabelText('Video link')).not.toBeInTheDocument()
  })

  it('lets the host choose when only the host controls the video', async () => {
    current = room({ playbackControl: 'HOST_ONLY' })

    await enterRoom(MEMBER)

    expect(screen.getByLabelText('Video link')).toBeVisible()
  })

  it('shows the video once it is chosen here', async () => {
    roomApi.setVideo.mockResolvedValue(playback(FILM, 1))
    const { user } = await enterRoom(GUEST)

    await user.type(screen.getByLabelText('Video link'), FILM.url)
    await user.click(screen.getByRole('button', { name: 'Watch this' }))

    expect(await player('Video player: Big Buck Bunny')).toBeVisible()
    expect(fakePlayers).toHaveLength(1)
    expect(fakePlayers[0].source).toMatchObject({ kind: 'html5', url: FILM.url })
    expect(screen.queryByRole('heading', { name: 'Choose something to watch' })).toBeNull()
  })

  it('shows the video once someone else chooses it', async () => {
    current = room({ playbackControl: 'HOST_ONLY' })
    const { socket } = await enterRoom(GUEST)

    announce(socket, playback(CLIP, 1))

    expect(await player()).toBeVisible()
    expect(fakePlayers[0].source).toMatchObject({ kind: 'youtube', videoId: 'dQw4w9WgXcQ' })
    // Chosen before the backend named videos itself: named by where it comes from
    expect(screen.getByRole('heading', { name: 'YouTube video' })).toBeVisible()
  })
})

describe('a room that is watching something', () => {
  beforeEach(() => {
    current = room({ playback: playback(FILM, 3) })
  })

  it('shows the video to someone who joins later', async () => {
    await enterRoom(GUEST)

    expect(await player('Video player: Big Buck Bunny')).toBeVisible()
    expect(screen.getByText('Big Buck Bunny')).toBeVisible()
    expect(fakePlayers).toHaveLength(1)
  })

  it("plays an uploaded video from the backend's address", async () => {
    current = room({ playback: playback(UPLOAD, 3) })

    await enterRoom(GUEST)

    await player('Video player: Holiday trip')
    expect(fakePlayers[0].source).toMatchObject({
      kind: 'html5',
      url: 'http://localhost:8080/api/rooms/ABC234/video/file/6f1c1f0e',
    })
  })

  it('swaps to another video when the room changes it', async () => {
    const { socket } = await enterRoom(GUEST)
    const first = fakePlayers[0]

    announce(socket, playback(CLIP, 4))

    await waitFor(() => expect(fakePlayers).toHaveLength(2))
    expect(first.destroy).toHaveBeenCalledTimes(1)
    expect(fakePlayers[1].source.kind).toBe('youtube')
  })

  it('keeps the same player while only the playback state changes', async () => {
    const { socket } = await enterRoom(GUEST)
    fakePlayers[0].ready()

    announce(socket, playback(FILM, 4, { playing: true, positionMs: 30_000 }))
    announce(socket, playback(FILM, 5, { playing: false, positionMs: 45_000 }))

    expect(fakePlayers).toHaveLength(1)
    expect(fakePlayers[0].destroy).not.toHaveBeenCalled()
  })

  it('ignores an older state that arrives late', async () => {
    const { socket } = await enterRoom(GUEST)

    announce(socket, playback(CLIP, 2))

    expect(fakePlayers).toHaveLength(1)
    expect(fakePlayers[0].source.kind).toBe('html5')
  })

  it('goes back to choosing when the video is removed', async () => {
    const { socket } = await enterRoom(GUEST)
    const first = fakePlayers[0]

    announce(socket, playback(null, 4))

    expect(await screen.findByRole('heading', { name: 'Choose something to watch' })).toBeVisible()
    expect(first.destroy).toHaveBeenCalledTimes(1)
  })

  it('stops the player when the room ends', async () => {
    const { socket } = await enterRoom(GUEST)
    const first = fakePlayers[0]

    act(() => socket.emit('/topic/rooms/ABC234', { type: 'ROOM_CLOSED', reason: 'HOST_LEFT' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This watch party has ended' }),
    ).toBeVisible()
    expect(first.destroy).toHaveBeenCalledTimes(1)
  })
})

describe('changing the video', () => {
  beforeEach(() => {
    current = room({ playback: playback(FILM, 3) })
  })

  it('replaces the video for the room from a dialog', async () => {
    roomApi.setVideo.mockResolvedValue(playback(CLIP, 4))
    const { user } = await enterRoom(GUEST)

    await user.click(screen.getByRole('button', { name: 'Change video' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Change the video' }))
    await user.type(dialog.getByLabelText('Video link'), CLIP.url)
    await user.click(dialog.getByRole('button', { name: 'Watch this' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(roomApi.setVideo).toHaveBeenCalledWith('ABC234', { url: CLIP.url, title: undefined })
    expect(fakePlayers).toHaveLength(2)
    expect(fakePlayers[1].source.kind).toBe('youtube')
  })

  it('keeps the dialog open, with the reason, when the backend refuses', async () => {
    roomApi.setVideo.mockRejectedValue(
      Object.assign(new Error('This YouTube link has no video id'), { status: 400 }),
    )
    const { user } = await enterRoom(GUEST)

    await user.click(screen.getByRole('button', { name: 'Change video' }))
    const dialog = within(await screen.findByRole('dialog'))
    await user.type(dialog.getByLabelText('Video link'), 'https://www.youtube.com/watch')
    await user.click(dialog.getByRole('button', { name: 'Watch this' }))

    expect(await dialog.findByRole('alert')).toHaveTextContent('This YouTube link has no video id')
    expect(fakePlayers).toHaveLength(1)
  })

  it('is not offered to a guest when only the host controls the video', async () => {
    current = room({ playbackControl: 'HOST_ONLY', playback: playback(FILM, 3) })

    await enterRoom(GUEST)

    await player()
    expect(screen.queryByRole('button', { name: 'Change video' })).not.toBeInTheDocument()
  })

  it('is offered to the host when only the host controls the video', async () => {
    current = room({ playbackControl: 'HOST_ONLY', playback: playback(FILM, 3) })

    await enterRoom(MEMBER)

    expect(screen.getByRole('button', { name: 'Change video' })).toBeVisible()
  })
})
