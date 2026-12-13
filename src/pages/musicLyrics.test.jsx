import { act, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { musicApi } from '@/services/api/musicApi'
import { roomApi } from '@/services/api/roomApi'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'
import { fire, setMedia, stubMediaMethods } from '@/test/fakeMediaElement'
import { fakeRoomSockets, resetFakeRoomSockets } from '@/test/fakeRoomSocket'
import { GUEST, MEMBER, renderApp } from '@/test/renderApp'

// Lyrics in a music room: looked up when the lyrics panel opens, for the room's current song,
// with the length the player measured; timed lines follow the player; another song gets its own;
// a listener can search by another name, and try again after a failed lookup.

vi.mock('@/services/api/roomApi')
vi.mock('@/services/api/musicApi')
vi.mock('@/services/websocket/roomSocket', async (original) => {
  const { createFakeRoomSocket } = await import('@/test/fakeRoomSocket')
  return { ...(await original()), createRoomSocket: createFakeRoomSocket }
})

const ADDED_AT = '2026-12-12T10:00:00Z'
const SONGS = [
  {
    id: 'yt',
    title: 'Never Gonna Give You Up',
    artist: 'Rick Astley',
    source: {
      provider: 'DIRECT_URL',
      url: 'https://cdn.example.com/never-gonna-give-you-up.mp3',
    },
    addedBy: MEMBER.id,
    addedByName: 'Asha',
    addedAt: ADDED_AT,
  },
  {
    id: 'up',
    title: 'track01',
    durationMs: 61_000,
    source: { provider: 'UPLOAD', url: '/api/rooms/ABC234/music/file/7c9e' },
    addedBy: GUEST.id,
    addedByName: 'Gita',
    addedAt: ADDED_AT,
  },
]

const SYNCED = {
  status: 'SYNCED',
  lines: [
    { timeMs: 18_800, text: "We're no strangers to love" },
    { timeMs: 22_860, text: 'You know the rules and so do I' },
  ],
  source: 'LRCLIB',
}

function room() {
  return {
    code: 'ABC234',
    name: 'Sunday chill',
    type: 'MUSIC',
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
    music: {
      queue: SONGS,
      currentTrackId: 'yt',
      playing: false,
      positionMs: 0,
      playbackRate: 1,
      updatedAt: Date.now(),
      playbackVersion: 1,
      queueVersion: 2,
    },
    serverTime: Date.now(),
  }
}

let current

beforeEach(() => {
  resetFakeRoomSockets()
  stubMediaMethods()
  useMusicPlayerStore.getState().reset()
  current = room()
  roomApi.join.mockImplementation(async () => current)
  roomApi.get.mockImplementation(async () => current)
  roomApi.leave.mockResolvedValue()
  musicApi.lyrics.mockResolvedValue(SYNCED)
})

async function enterRoom() {
  const view = renderApp('/music/ABC234', { as: GUEST })
  await screen.findByRole('heading', { level: 1, name: 'Sunday chill' })
  await waitFor(() => expect(fakeRoomSockets.at(-1)?.connect).toHaveBeenCalled())
  const socket = fakeRoomSockets.at(-1)
  act(() => socket.open())
  await waitFor(() => expect(view.queryClient.isFetching()).toBe(0))
  return { ...view, socket }
}

const audio = () => document.querySelector('[data-testid="music-player"] audio')
const openLyrics = (user) =>
  user.click(
    within(screen.getByRole('tablist', { name: 'Lyrics, chat and people' })).getByRole('tab', {
      name: /lyrics/i,
    }),
  )
// The line being sung, in the lyrics (the queue marks its playing song the same way)
const sung = () =>
  within(screen.getByRole('region', { name: 'Lyrics' })).queryByText(
    (_, element) => element?.getAttribute('aria-current') === 'true',
  )

/** The browser has read the song's length. */
function loaded(duration) {
  act(() => {
    setMedia(audio(), { duration, paused: true })
    fire(audio(), 'loadedmetadata')
  })
}

describe('lyrics in the room', () => {
  it('are looked up when the panel opens, with the length the player measured', async () => {
    const { user } = await enterRoom()

    await openLyrics(user)
    // The song does not say how long it is: the lookup waits for the player
    expect(screen.getByRole('status', { name: 'Looking for the lyrics' })).toBeVisible()
    expect(musicApi.lyrics).not.toHaveBeenCalled()

    loaded(213.4)
    expect(await screen.findByText("We're no strangers to love")).toBeVisible()
    expect(musicApi.lyrics).toHaveBeenCalledWith('ABC234', 'yt', {
      durationMs: 213_400,
      title: undefined,
      artist: undefined,
      signal: expect.anything(),
    })
    expect(screen.getByText('Lyrics from LRCLIB')).toBeVisible()
  })

  it('follow the song as it plays', async () => {
    const { user } = await enterRoom()
    loaded(213)
    await openLyrics(user)
    await screen.findByText("We're no strangers to love")

    act(() => {
      setMedia(audio(), { currentTime: 23 })
      fire(audio(), 'timeupdate')
    })

    expect(sung()).toHaveTextContent('You know the rules and so do I')
  })

  it('are looked up again for the next song, which knows its own length', async () => {
    const { user, socket } = await enterRoom()
    loaded(213)
    await openLyrics(user)
    await screen.findByText("We're no strangers to love")
    musicApi.lyrics.mockResolvedValueOnce({ status: 'INSTRUMENTAL', source: 'LRCLIB' })

    current = { ...current, music: { ...current.music, currentTrackId: 'up', playbackVersion: 2 } }
    act(() =>
      socket.emit('/topic/rooms/ABC234/music', {
        type: 'MUSIC_TRACK_CHANGED',
        roomCode: 'ABC234',
        music: current.music,
      }),
    )

    expect(await screen.findByText('An instrumental')).toBeVisible()
    // An upload knows its length: it is not sent, and nothing is waited for
    expect(musicApi.lyrics).toHaveBeenLastCalledWith('ABC234', 'up', {
      durationMs: undefined,
      title: undefined,
      artist: undefined,
      signal: expect.anything(),
    })
  })

  it('for a next song that does not know its length, wait for its own player, not the last one', async () => {
    const next = {
      ...SONGS[0],
      id: 'next',
      title: 'Together Forever',
      source: { provider: 'DIRECT_URL', url: 'https://cdn.example.com/together-forever.mp3' },
    }
    current = { ...current, music: { ...current.music, queue: [...SONGS, next] } }
    const { user, socket } = await enterRoom()
    loaded(213)
    await openLyrics(user)
    await screen.findByText("We're no strangers to love")

    current = {
      ...current,
      music: { ...current.music, currentTrackId: 'next', playbackVersion: 2 },
    }
    act(() =>
      socket.emit('/topic/rooms/ABC234/music', {
        type: 'MUSIC_TRACK_CHANGED',
        roomCode: 'ABC234',
        music: current.music,
      }),
    )
    await screen.findByRole('status', { name: 'Looking for the lyrics' })

    // The last song's player (ready, 3:33 long) is no reason to ask for this one, of unknown length
    expect(musicApi.lyrics).toHaveBeenCalledTimes(1)
    loaded(201)
    await waitFor(() =>
      expect(musicApi.lyrics).toHaveBeenLastCalledWith(
        'ABC234',
        'next',
        expect.objectContaining({ durationMs: 201_000 }),
      ),
    )
  })

  it('can be searched for by another name when none are found', async () => {
    musicApi.lyrics.mockResolvedValueOnce({ status: 'NOT_FOUND' })
    const { user } = await enterRoom()
    loaded(213)
    await openLyrics(user)

    expect(await screen.findByText('No lyrics found')).toBeVisible()
    await user.clear(screen.getByLabelText('Song'))
    await user.type(screen.getByLabelText('Song'), 'Never Gonna Give You Up')
    await user.click(screen.getByRole('button', { name: 'Search' }))

    expect(await screen.findByText("We're no strangers to love")).toBeVisible()
    expect(musicApi.lyrics).toHaveBeenLastCalledWith('ABC234', 'yt', {
      durationMs: 213_000,
      title: 'Never Gonna Give You Up',
      artist: 'Rick Astley',
      signal: expect.anything(),
    })
  })

  it('can be looked up again after the service did not answer', async () => {
    musicApi.lyrics.mockResolvedValueOnce({ status: 'UNAVAILABLE' })
    const { user } = await enterRoom()
    loaded(213)
    await openLyrics(user)

    await user.click(await screen.findByRole('button', { name: 'Try again' }))

    expect(await screen.findByText("We're no strangers to love")).toBeVisible()
    expect(musicApi.lyrics).toHaveBeenCalledTimes(2)
  })

  it('a request that fails is a failed lookup too', async () => {
    musicApi.lyrics.mockRejectedValue(new Error('Network Error'))
    const { user } = await enterRoom()
    loaded(213)
    await openLyrics(user)

    expect(
      await screen.findByText('Lyrics can’t be looked up right now', {}, { timeout: 5_000 }),
    ).toBeVisible()
  })
})
