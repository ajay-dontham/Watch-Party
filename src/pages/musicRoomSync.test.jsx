import { act, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { roomApi } from '@/services/api/roomApi'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'
import { fire, setMedia, stubMediaMethods } from '@/test/fakeMediaElement'
import { fakeRoomSockets, resetFakeRoomSockets } from '@/test/fakeRoomSocket'
import { GUEST, MEMBER, renderApp } from '@/test/renderApp'

// A music room plays in step: play, pause, seek and changes of song go to the room, every
// listener's player follows the room's state (where the song is by now, by the server's clock),
// and what only a listener's player knows (the song ended, it is waiting for data) is told to the
// room. The test plays the server: it answers through the fake connection.

vi.mock('@/services/api/roomApi')
vi.mock('@/services/websocket/roomSocket', async (original) => {
  const { createFakeRoomSocket } = await import('@/test/fakeRoomSocket')
  return { ...(await original()), createRoomSocket: createFakeRoomSocket }
})

const ADDED_AT = '2026-12-09T10:00:00Z'
const SONGS = [
  {
    id: 't1',
    title: 'Midnight City',
    artist: 'M83',
    durationMs: 243_000,
    source: { provider: 'DIRECT_URL', url: 'https://cdn.example.com/midnight-city.mp3' },
    addedBy: MEMBER.id,
    addedByName: 'Asha',
    addedAt: ADDED_AT,
  },
  {
    id: 't2',
    title: 'Holiday recording',
    durationMs: 61_000,
    source: { provider: 'UPLOAD', url: '/api/rooms/ABC234/music/file/7c9e' },
    addedBy: GUEST.id,
    addedByName: 'Gita',
    addedAt: ADDED_AT,
  },
]

const MUSIC_TOPIC = '/topic/rooms/ABC234/music'
const PLAYBACK = '/app/rooms/ABC234/music/playback'
const TRACK = '/app/rooms/ABC234/music/track'
const ENDED = '/app/rooms/ABC234/music/ended'
const BUFFERING = '/app/rooms/ABC234/music/buffering'
const STATE = '/app/rooms/ABC234/music'
/** The server's clock, compared with this device's. */
const SERVER_AHEAD_MS = 7_000
const serverNow = () => Date.now() + SERVER_AHEAD_MS

/** The room's music: paused at the start of the first song unless said otherwise. */
const music = (changes = {}) => ({
  queue: SONGS,
  currentTrackId: 't1',
  playing: false,
  positionMs: 0,
  playbackRate: 1,
  updatedAt: serverNow() - 60_000,
  updatedBy: MEMBER.id,
  playbackVersion: 1,
  queueVersion: 2,
  ...changes,
})

/** A music room hosted by Asha (MEMBER), with Gita (GUEST) in it. */
function room({ playbackControl = 'EVERYONE', state = music() } = {}) {
  return {
    code: 'ABC234',
    name: 'Sunday chill',
    type: 'MUSIC',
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
    music: state,
    serverTime: serverNow(),
  }
}

let current
let media

beforeEach(() => {
  resetFakeRoomSockets()
  media = stubMediaMethods()
  useMusicPlayerStore.getState().reset()
  current = room()
  roomApi.join.mockImplementation(async () => current)
  roomApi.get.mockImplementation(async () => current)
  roomApi.leave.mockResolvedValue()
})

const sentTo = (socket, destination) =>
  socket.sent.filter((message) => message.destination === destination).map(({ body }) => body)

async function enterRoom(viewer = GUEST) {
  const view = renderApp('/music/ABC234', { as: viewer })
  await screen.findByRole('heading', { level: 1, name: 'Sunday chill' })
  await waitFor(() => expect(fakeRoomSockets.at(-1)?.connect).toHaveBeenCalled())
  const socket = fakeRoomSockets.at(-1)
  act(() => socket.open())
  await waitFor(() => expect(view.queryClient.isFetching()).toBe(0))
  // The server answers the request for its time
  const { clientTime } = sentTo(socket, '/app/rooms/ABC234/time').at(-1)
  act(() =>
    socket.emit('/user/queue/time', { clientTime, serverTime: clientTime + SERVER_AHEAD_MS }),
  )
  return { ...view, socket }
}

/** The server announces a change of the room's music (also in the room's details). */
function announce(socket, type, changes) {
  current = {
    ...current,
    music: { ...current.music, playbackVersion: current.music.playbackVersion + 1, ...changes },
  }
  act(() => socket.emit(MUSIC_TOPIC, { type, roomCode: 'ABC234', music: current.music }))
}

const stage = () => within(screen.getByRole('region', { name: 'Now playing' }))
const audio = () => document.querySelector('[data-testid="music-player"] audio')

/** The browser has read the song's length: the player is ready. */
function loaded(element = audio(), duration = 243) {
  act(() => {
    setMedia(element, { duration, paused: true })
    fire(element, 'loadedmetadata')
  })
}

/** The browser started playing. */
function started(element = audio()) {
  act(() => {
    setMedia(element, { paused: false })
    fire(element, 'playing')
  })
}

describe('playing together', () => {
  it('sends play and pause to the room, with the song and the state they were made from', async () => {
    const { user, socket } = await enterRoom()
    loaded()

    await user.click(stage().getByRole('button', { name: 'Play' }))
    // Applied here at once, in the click (browsers allow sound to start from one)...
    expect(media.play).toHaveBeenCalledTimes(1)
    // ...and asked of the room
    expect(sentTo(socket, PLAYBACK)).toEqual([
      { trackId: 't1', playing: true, positionMs: 0, version: 1 },
    ])

    // The song plays on to 0:12, where the room's state says it is (a player far from the room's
    // state would rightly be put back by the routine check, once a second)
    started()
    act(() => setMedia(audio(), { currentTime: 12 }))
    announce(socket, 'MUSIC_PLAY', {
      playing: true,
      positionMs: 12_000,
      updatedAt: serverNow(),
      updatedBy: GUEST.id,
    })
    expect(
      await stage().findByText(/Playing for everyone in the room · last change by you/),
    ).toBeVisible()

    await user.click(stage().getByRole('button', { name: 'Pause' }))
    expect(media.pause).toHaveBeenCalled()
    // Commands go at least 150 ms apart (a dragged seek bar would send dozens a second)
    await waitFor(() => expect(sentTo(socket, PLAYBACK)).toHaveLength(2))
    const pause = sentTo(socket, PLAYBACK).at(-1)
    expect(pause).toMatchObject({ trackId: 't1', playing: false, version: 2 })
    // Where the player was: 0:12, or a little later if the room's clock moved it on meanwhile
    expect(pause.positionMs).toBeGreaterThanOrEqual(12_000)
    expect(pause.positionMs).toBeLessThan(13_500)
  })

  it('follows what someone else does: plays from where the room is by now, and pauses', async () => {
    const { socket } = await enterRoom()
    loaded()

    // Asha pressed play at 1:00, five seconds ago
    announce(socket, 'MUSIC_PLAY', {
      playing: true,
      positionMs: 60_000,
      updatedAt: serverNow() - 5_000,
      updatedBy: MEMBER.id,
    })
    await waitFor(() => expect(media.play).toHaveBeenCalled())
    // (the measured clock is a few milliseconds short of the test's: half the fake round trip)
    expect(audio().currentTime).toBeGreaterThanOrEqual(64.9)
    expect(audio().currentTime).toBeLessThan(67)
    expect(await stage().findByText(/last change by Asha/)).toBeVisible()

    started()
    announce(socket, 'MUSIC_PAUSE', {
      playing: false,
      positionMs: 90_000,
      updatedAt: serverNow(),
      updatedBy: MEMBER.id,
    })
    await waitFor(() => expect(media.pause).toHaveBeenCalled())
    expect(audio().currentTime).toBe(90)
  })

  it('joins a song under way where the room is', async () => {
    current = room({
      state: music({ playing: true, positionMs: 30_000, updatedAt: serverNow() - 10_000 }),
    })
    await enterRoom()
    loaded()

    await waitFor(() => expect(media.play).toHaveBeenCalled())
    expect(audio().currentTime).toBeGreaterThanOrEqual(39.9)
    expect(audio().currentTime).toBeLessThan(42)
  })

  it('ignores a state that arrives after a newer one', async () => {
    const { socket } = await enterRoom()
    loaded()

    const late = { ...current.music, playing: false, positionMs: 5_000, playbackVersion: 2 }
    announce(socket, 'MUSIC_PLAY', {
      playing: true,
      positionMs: 100_000,
      updatedAt: serverNow(),
      playbackVersion: 3,
    })
    act(() => socket.emit(MUSIC_TOPIC, { type: 'MUSIC_PAUSE', roomCode: 'ABC234', music: late }))

    expect(await stage().findByText(/Playing for everyone/)).toBeVisible()
    await waitFor(() => expect(media.play).toHaveBeenCalled())
    expect(media.pause).not.toHaveBeenCalled()
  })

  it('moves to another song when the room does, not before', async () => {
    const { user, socket } = await enterRoom()

    await user.click(stage().getByRole('button', { name: 'Next song' }))
    expect(sentTo(socket, TRACK)).toEqual([{ trackId: 't2', version: 1 }])
    expect(stage().getByRole('heading', { name: 'Midnight City' })).toBeVisible()

    announce(socket, 'MUSIC_TRACK_CHANGED', {
      currentTrackId: 't2',
      playing: true,
      positionMs: 0,
      updatedAt: serverNow(),
    })
    expect(await stage().findByRole('heading', { name: 'Holiday recording' })).toBeVisible()
    loaded(audio(), 61)
    await waitFor(() => expect(media.play).toHaveBeenCalled())
  })

  it('says why the room refused an action', async () => {
    const { user, socket } = await enterRoom()

    await user.click(stage().getByRole('button', { name: 'Next song' }))
    act(() => socket.refuse('Someone else changed the music at the same moment.'))

    expect(
      await stage().findByText('Someone else changed the music at the same moment.'),
    ).toHaveAttribute('role', 'alert')
    expect(stage().getByRole('heading', { name: 'Midnight City' })).toBeVisible()
  })

  it('waits with the controls while the connection is down, and catches up when it is back', async () => {
    const { socket } = await enterRoom()
    loaded()
    expect(socket.listenerCount(STATE)).toBe(1)

    act(() => socket.drop())
    expect(stage().getByRole('button', { name: 'Play' })).toBeDisabled()
    expect(stage().getByRole('button', { name: 'Next song' })).toBeDisabled()

    // Meanwhile the room went on to the next song; on reconnecting the server says so
    current = {
      ...current,
      music: music({
        currentTrackId: 't2',
        playing: true,
        positionMs: 20_000,
        updatedAt: serverNow(),
        playbackVersion: 5,
      }),
    }
    act(() => socket.open())
    act(() =>
      socket.emit(STATE, { type: 'MUSIC_STATE_SYNC', roomCode: 'ABC234', music: current.music }),
    )
    expect(await stage().findByRole('heading', { name: 'Holiday recording' })).toBeVisible()
    await waitFor(() => expect(stage().getByRole('button', { name: 'Next song' })).toBeDisabled())
    expect(stage().getByRole('button', { name: 'Previous song' })).toBeEnabled()
  })

  it('asks the listener for a click when the browser will not start the sound', async () => {
    media.play.mockRejectedValue(
      Object.assign(new Error('Not allowed'), { name: 'NotAllowedError' }),
    )
    current = room({ state: music({ playing: true, positionMs: 0, updatedAt: serverNow() }) })
    const { user } = await enterRoom()
    loaded()

    const join = await stage().findByRole('button', { name: 'Listen with the room' })
    expect(stage().getByText(/Your browser needs a click/)).toBeVisible()

    media.play.mockResolvedValue()
    const asked = media.play.mock.calls.length
    await user.click(join)
    expect(media.play.mock.calls.length).toBeGreaterThan(asked)
    started()
    await waitFor(() =>
      expect(stage().queryByRole('button', { name: 'Listen with the room' })).toBeNull(),
    )
  })
})

describe('the end of a song', () => {
  async function playToTheEnd(viewer, playbackControl) {
    current = room({
      playbackControl,
      state: music({ playing: true, positionMs: 240_000, updatedAt: serverNow() }),
    })
    const view = await enterRoom(viewer)
    loaded()
    started()
    act(() => {
      setMedia(audio(), { currentTime: 243, ended: true, paused: true })
      fire(audio(), 'ended')
    })
    return view
  }

  it('is told to the room by a listener who may control the music', async () => {
    const { socket } = await playToTheEnd(GUEST, 'EVERYONE')

    await waitFor(() =>
      expect(sentTo(socket, ENDED)).toEqual([{ trackId: 't1', positionMs: 243_000 }]),
    )
  })

  it('is left to the host when only the host controls the music', async () => {
    const { socket } = await playToTheEnd(GUEST, 'HOST_ONLY')

    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(sentTo(socket, ENDED)).toEqual([])
  })
})

describe('buffering', () => {
  it('is told to the room when the player waits for data, by anyone', async () => {
    current = room({
      playbackControl: 'HOST_ONLY',
      state: music({ playing: true, positionMs: 0, updatedAt: serverNow() }),
    })
    const { socket } = await enterRoom(GUEST)
    loaded()
    started()

    act(() => fire(audio(), 'waiting'))
    await waitFor(() => expect(sentTo(socket, BUFFERING)).toEqual([{ buffering: true }]), {
      timeout: 2_500,
    })
    act(() => fire(audio(), 'playing'))
    expect(sentTo(socket, BUFFERING)).toEqual([{ buffering: true }, { buffering: false }])
  })

  it('shows who in the room is waiting for their player', async () => {
    const { user, socket } = await enterRoom()
    await user.click(screen.getByRole('tab', { name: /people/i }))
    const asha = () => screen.getByText('Asha', { selector: 'span' }).closest('li')

    act(() =>
      socket.emit(MUSIC_TOPIC, { type: 'MUSIC_BUFFERING', actorId: MEMBER.id, buffering: true }),
    )
    expect(await within(asha()).findByText('Buffering')).toBeVisible()

    act(() =>
      socket.emit(MUSIC_TOPIC, { type: 'MUSIC_BUFFERING', actorId: MEMBER.id, buffering: false }),
    )
    await waitFor(() => expect(within(asha()).queryByText('Buffering')).toBeNull())

    // Forgotten when the connection drops: the reports start again from scratch
    act(() =>
      socket.emit(MUSIC_TOPIC, { type: 'MUSIC_BUFFERING', actorId: MEMBER.id, buffering: true }),
    )
    await within(asha()).findByText('Buffering')
    act(() => socket.drop())
    await waitFor(() => expect(within(asha()).queryByText('Buffering')).toBeNull())
  })
})

describe('what the review of Phase 10 changed', () => {
  it('a play that comes without the queue moves the player and keeps the queue', async () => {
    const { socket } = await enterRoom()
    loaded()

    act(() =>
      socket.emit(MUSIC_TOPIC, {
        type: 'MUSIC_PLAY',
        roomCode: 'ABC234',
        playback: {
          currentTrackId: 't1',
          playing: true,
          positionMs: 30_000,
          playbackRate: 1,
          updatedAt: serverNow(),
          updatedBy: MEMBER.id,
          playbackVersion: 2,
          queueVersion: 2,
        },
      }),
    )

    await waitFor(() => expect(media.play).toHaveBeenCalled())
    expect(audio().currentTime).toBeGreaterThanOrEqual(29.9)
    expect(screen.getByRole('list', { name: 'Songs in the queue' })).toHaveTextContent(
      'Holiday recording',
    )
    expect(roomApi.get).toHaveBeenCalledTimes(1) // nothing was missed: nothing asked again
  })

  it('a playback that goes with a newer queue asks for the room again', async () => {
    const { socket } = await enterRoom()
    const asked = roomApi.get.mock.calls.length

    act(() =>
      socket.emit(MUSIC_TOPIC, {
        type: 'MUSIC_PAUSE',
        roomCode: 'ABC234',
        playback: { currentTrackId: 't1', playing: false, playbackVersion: 5, queueVersion: 9 },
      }),
    )

    await waitFor(() => expect(roomApi.get.mock.calls.length).toBeGreaterThan(asked))
  })

  it('an answer about the room older than the music a message brought does not take it back', async () => {
    const view = await enterRoom()
    const { socket } = view
    // The room's details are on their way, and slow; meanwhile the room goes on to the next song
    let answer
    roomApi.get.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    )
    act(() => socket.drop())
    act(() => socket.open())
    act(() =>
      socket.emit(MUSIC_TOPIC, {
        type: 'MUSIC_TRACK_CHANGED',
        roomCode: 'ABC234',
        music: music({ currentTrackId: 't2', playbackVersion: 3 }),
      }),
    )
    expect(await stage().findByRole('heading', { name: 'Holiday recording' })).toBeVisible()

    // The answer was made before that: still on the first song
    await act(async () => {
      answer(room())
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    await waitFor(() => expect(view.queryClient.isFetching()).toBe(0))

    expect(stage().getByRole('heading', { name: 'Holiday recording' })).toBeVisible()
  })

  it('the end of a song is told once the connection is back, if it was down then', async () => {
    current = room({ state: music({ playing: true, positionMs: 240_000, updatedAt: serverNow() }) })
    const { socket } = await enterRoom()
    loaded()
    started()

    act(() => socket.drop())
    act(() => {
      setMedia(audio(), { currentTime: 243, ended: true, paused: true })
      fire(audio(), 'ended')
    })
    expect(sentTo(socket, ENDED)).toEqual([])

    act(() => socket.open())
    await waitFor(() =>
      expect(sentTo(socket, ENDED)).toEqual([{ trackId: 't1', positionMs: 243_000 }]),
    )
  })

  it('someone who goes offline is not shown buffering any more', async () => {
    const { user, socket } = await enterRoom()
    await user.click(screen.getByRole('tab', { name: /people/i }))
    const asha = () => screen.getByText('Asha', { selector: 'span' }).closest('li')
    act(() =>
      socket.emit(MUSIC_TOPIC, { type: 'MUSIC_BUFFERING', actorId: MEMBER.id, buffering: true }),
    )
    await within(asha()).findByText('Buffering')

    // Her tab closed: she never said she stopped waiting
    act(() =>
      socket.emit('/topic/rooms/ABC234', {
        type: 'PARTICIPANT_OFFLINE',
        roomCode: 'ABC234',
        participantId: MEMBER.id,
      }),
    )

    await waitFor(() => expect(within(asha()).queryByText('Buffering')).toBeNull())
  })
})
