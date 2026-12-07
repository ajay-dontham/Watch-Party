import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { roomApi } from '@/services/api/roomApi'
import { fakeRoomSockets, resetFakeRoomSockets } from '@/test/fakeRoomSocket'
import { fakePlayers, resetFakePlayers } from '@/test/fakeVideoPlayer'
import { GUEST, MEMBER, renderApp } from '@/test/renderApp'

// Synchronized playback on the room page: the player follows the room, and what the viewer
// does goes to the room. (The rules themselves are tested in features/playback/playbackSync.)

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
const PLAYBACK_COMMANDS = '/app/rooms/ABC234/playback'
const TIME_REQUESTS = '/app/rooms/ABC234/time'
const FILM = {
  type: 'DIRECT_URL',
  url: 'https://cdn.example.com/film.mp4',
  title: 'Big Buck Bunny',
}
const CLIP = { type: 'YOUTUBE', url: 'https://youtu.be/dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' }
const SERVER_AHEAD_MS = 7_000 // the server's clock, compared with this device's
const RAVI = 'user-ravi'

const serverNow = () => Date.now() + SERVER_AHEAD_MS

let version

/** A playback state as the server would send it now. `ago`: how long ago (ms) it changed. */
function playback({ playing = false, at = 0, ago = 0, by = RAVI, source = FILM } = {}) {
  version += 1
  return {
    source,
    playing,
    positionMs: at * 1000,
    playbackRate: 1,
    updatedAt: serverNow() - ago,
    updatedBy: by,
    version,
    serverTime: serverNow(),
  }
}

/** A room hosted by Asha (MEMBER), with Gita (GUEST) in it. */
function room({ playbackControl = 'EVERYONE', state } = {}) {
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
    playback: state,
  }
}

let current

beforeEach(() => {
  resetFakeRoomSockets()
  resetFakePlayers()
  version = 0
  roomApi.join.mockImplementation(async () => current)
  roomApi.get.mockImplementation(async () => current)
  roomApi.leave.mockResolvedValue()
})

const sentTo = (socket, destination) =>
  socket.sent.filter((message) => message.destination === destination).map(({ body }) => body)
const commands = (socket) => sentTo(socket, PLAYBACK_COMMANDS)

/** The server answers the page's latest request for its time. */
function answerClock(socket) {
  const { clientTime } = sentTo(socket, TIME_REQUESTS).at(-1)
  act(() =>
    socket.emit('/user/queue/time', { clientTime, serverTime: clientTime + SERVER_AHEAD_MS }),
  )
}

/**
 * Opens the room page with a live connection, a measured clock and a loaded video.
 * `clock: false` leaves the clock unmeasured; `loaded: false` leaves the video loading.
 */
async function enterRoom(viewer = GUEST, { clock = true, loaded = true, duration = 600 } = {}) {
  const view = renderApp('/rooms/ABC234', { as: viewer })
  await screen.findByRole('heading', { level: 1, name: 'Friday movie night' })
  await waitFor(() => expect(fakeRoomSockets.at(-1)?.connect).toHaveBeenCalled())
  const socket = fakeRoomSockets.at(-1)
  act(() => socket.open())
  await waitFor(() => expect(roomApi.get).toHaveBeenCalled())
  await waitFor(() => expect(view.queryClient.isFetching()).toBe(0))
  if (clock) {
    answerClock(socket)
  }
  const player = fakePlayers.at(-1)
  if (loaded) {
    player.ready({ duration })
  }
  return { ...view, socket, player }
}

/**
 * The player was last sent to where a room playing from `seconds` is by now. The test itself
 * takes time, during which the room plays on: a little later is right, earlier never is.
 */
function expectLastSeekNear(player, seconds) {
  const [target] = player.seek.mock.calls.at(-1)
  expect(target).toBeGreaterThanOrEqual(seconds)
  expect(target).toBeLessThan(seconds + 5)
}

const announce = (socket, state) => act(() => socket.emit(PLAYBACK_TOPIC, state))
const button = (name) => screen.getByRole('button', { name })
const seekBar = () => screen.getByRole('slider', { name: 'Seek' })

describe('joining', () => {
  it('measures the clock as soon as it is connected', async () => {
    current = room({ state: playback({ at: 45 }) })

    const { socket } = await enterRoom(GUEST, { clock: false })

    expect(sentTo(socket, TIME_REQUESTS)[0]).toEqual({ clientTime: expect.any(Number) })
  })

  it('shows a paused room on the picture where it was paused', async () => {
    current = room({ state: playback({ at: 45 }) })

    const { player, socket } = await enterRoom()

    expect(player.seek).toHaveBeenCalledWith(45)
    expect(player.play).not.toHaveBeenCalled()
    expect(button('Play')).toBeEnabled()
    expect(commands(socket)).toEqual([])
  })

  it('joins a playing room where it is by now', async () => {
    current = room({ state: playback({ playing: true, at: 20, ago: 10_000 }) })

    const { player, socket } = await enterRoom()

    await waitFor(() => expect(player.status).toBe('playing'))
    expectLastSeekNear(player, 30)
    expect(await screen.findByRole('button', { name: 'Pause' })).toBeVisible()
    expect(commands(socket)).toEqual([]) // following is not an action
  })

  it('waits for the clock before joining a playing room', async () => {
    current = room({ state: playback({ playing: true, at: 20, ago: 10_000 }) })
    const { player, socket } = await enterRoom(GUEST, { clock: false })
    expect(player.play).not.toHaveBeenCalled()

    answerClock(socket)

    await waitFor(() => expect(player.status).toBe('playing'))
    expectLastSeekNear(player, 30)
  })
})

describe('what the viewer does goes to the room', () => {
  beforeEach(() => {
    current = room({ state: playback({ at: 45 }) })
  })

  it('play', async () => {
    const { user, player, socket } = await enterRoom()

    await user.click(button('Play'))

    expect(commands(socket)).toEqual([{ playing: true, positionMs: 45_000, version: 1 }])
    expect(player.play).toHaveBeenCalledTimes(1) // at once, without waiting for the server
    expect(button('Pause')).toBeVisible()
  })

  it('pause', async () => {
    const { user, player, socket } = await enterRoom()
    await user.click(button('Play'))
    announce(socket, playback({ playing: true, at: 45, by: GUEST.id })) // the server's answer

    await user.click(button('Pause'))

    expect(player.pause).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(commands(socket)).toHaveLength(2))
    const [, pause] = commands(socket)
    expect(pause.playing).toBe(false)
    expect(pause.version).toBe(2) // made from the state the answer brought
    expect(pause.positionMs).toBeGreaterThanOrEqual(45_000)
    expect(pause.positionMs).toBeLessThan(47_000)
  })

  it('seek', async () => {
    const { player, socket } = await enterRoom()

    fireEvent.change(seekBar(), { target: { value: '300000' } })

    expect(player.seek).toHaveBeenLastCalledWith(300)
    expect(commands(socket)).toEqual([{ playing: false, positionMs: 300_000, version: 1 }])
  })

  it('the keyboard', async () => {
    const { user, socket } = await enterRoom()
    button('Play').focus()

    await user.keyboard('k')
    expect(commands(socket).at(-1)).toMatchObject({ playing: true })
    announce(socket, playback({ playing: true, at: 45, by: GUEST.id })) // the server's answer

    await user.keyboard('{ArrowRight}')
    await waitFor(() => expect(commands(socket)).toHaveLength(2))
    const seek = commands(socket).at(-1)
    expect(seek.playing).toBe(true)
    expect(seek.positionMs).toBeGreaterThanOrEqual(50_000)
  })

  it("is not undone by the server's answer", async () => {
    const { user, player, socket } = await enterRoom()
    await user.click(button('Play'))

    announce(socket, playback({ playing: true, at: 45, by: GUEST.id }))

    expect(player.status).toBe('playing')
    expect(player.pause).not.toHaveBeenCalled()
    expect(commands(socket)).toHaveLength(1) // and it is not sent again
  })
})

describe('what others do happens here', () => {
  beforeEach(() => {
    current = room({ state: playback({ at: 45 }) })
  })

  it('play', async () => {
    const { player, socket } = await enterRoom()

    announce(socket, playback({ playing: true, at: 45 }))

    await waitFor(() => expect(player.status).toBe('playing'))
    expect(await screen.findByRole('button', { name: 'Pause' })).toBeVisible()
    expect(commands(socket)).toEqual([])
  })

  it('pause, on the same picture', async () => {
    const { player, socket } = await enterRoom()
    announce(socket, playback({ playing: true, at: 45 }))
    await waitFor(() => expect(player.status).toBe('playing'))

    announce(socket, playback({ playing: false, at: 52.5 }))

    await waitFor(() => expect(player.status).toBe('paused'))
    expect(player.seek).toHaveBeenLastCalledWith(52.5)
    expect(commands(socket)).toEqual([])
  })

  it('seek', async () => {
    const { player, socket } = await enterRoom()

    announce(socket, playback({ playing: false, at: 400 }))

    await waitFor(() => expect(player.seek).toHaveBeenLastCalledWith(400))
    expect(commands(socket)).toEqual([])
  })

  it('a new video starts from its own state', async () => {
    const { socket } = await enterRoom()

    announce(socket, playback({ source: CLIP, at: 0 }))

    await waitFor(() => expect(fakePlayers).toHaveLength(2))
    fakePlayers[1].ready()
    expect(fakePlayers[1].play).not.toHaveBeenCalled()

    announce(socket, playback({ source: CLIP, playing: true, at: 0 }))
    await waitFor(() => expect(fakePlayers[1].status).toBe('playing'))
    expect(fakePlayers[0].play).not.toHaveBeenCalled() // the old player is out of it
  })
})

describe('who may control playback', () => {
  it('everyone, by default, and the page says so', async () => {
    current = room({ state: playback({ at: 45 }) })

    await enterRoom(GUEST)

    expect(button('Play')).toBeEnabled()
    expect(seekBar()).toBeEnabled()
    expect(screen.getByText(/play, pause and seek apply to the whole room/)).toBeVisible()
  })

  it('only the host, in a host-only room: a guest watches along', async () => {
    current = room({ playbackControl: 'HOST_ONLY', state: playback({ at: 45 }) })

    const { player, socket } = await enterRoom(GUEST)

    expect(button('Play')).toBeDisabled()
    expect(seekBar()).toBeDisabled()
    expect(screen.getByText(/Only the host can play, pause and seek/)).toBeVisible()
    expect(button('Mute')).toBeEnabled() // their own volume is theirs

    announce(socket, playback({ playing: true, at: 45 }))
    await waitFor(() => expect(player.status).toBe('playing'))
    expect(screen.getByRole('button', { name: 'Pause' })).toBeDisabled()
    expect(commands(socket)).toEqual([])
  })

  it('the host of a host-only room controls it', async () => {
    current = room({ playbackControl: 'HOST_ONLY', state: playback({ at: 45 }) })

    const { user, socket } = await enterRoom(MEMBER)
    await user.click(button('Play'))

    expect(commands(socket)).toEqual([{ playing: true, positionMs: 45_000, version: 1 }])
  })

  it("shows the server's reason when it refuses an action, and goes back to the room", async () => {
    current = room({ state: playback({ at: 45 }) })
    const { user, player, socket } = await enterRoom()
    await user.click(button('Play'))

    act(() => socket.refuse('Only the host can control playback in this room'))

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Only the host can control playback in this room',
    )
    expect(player.status).toBe('paused') // as the room still is
  })
})

describe('without a connection', () => {
  it('switches play and seek off until the connection is back', async () => {
    current = room({ state: playback({ at: 45 }) })
    const { user, socket } = await enterRoom()

    act(() => socket.drop())

    expect(button('Play')).toBeDisabled()
    expect(seekBar()).toBeDisabled()
    expect(screen.getByText(/Not connected: play, pause and seek work again/)).toBeVisible()

    act(() => socket.open())
    await waitFor(() => expect(button('Play')).toBeEnabled())
    await user.click(button('Play'))
    expect(commands(socket)).toHaveLength(1)
  })

  it('catches up with what happened in the meantime', async () => {
    current = room({ state: playback({ at: 45 }) })
    const { player, socket } = await enterRoom()
    act(() => socket.drop())

    // While away, the room started playing; no message reached this page
    current = room({ state: playback({ playing: true, at: 45, ago: 5_000 }) })
    act(() => socket.open())

    await waitFor(() => expect(player.status).toBe('playing'))
    expectLastSeekNear(player, 50)
  })
})

describe('when the browser will not start playback without a click', () => {
  it('asks for the click, then joins the room where it is', async () => {
    current = room({ state: playback({ playing: true, at: 20, ago: 10_000 }) })
    const { user, player, socket } = await enterRoom(GUEST, { loaded: false })
    player.allowsPlay = false
    player.ready({ duration: 600 })

    const join = await screen.findByRole('button', { name: 'Join playback' })
    expect(player.status).toBe('paused')

    player.allowsPlay = true
    await user.click(join)

    await waitFor(() => expect(player.status).toBe('playing'))
    expect(screen.queryByRole('button', { name: 'Join playback' })).not.toBeInTheDocument()
    expectLastSeekNear(player, 30)
    expect(commands(socket)).toEqual([]) // joining in is not an action for the room
  })
})
