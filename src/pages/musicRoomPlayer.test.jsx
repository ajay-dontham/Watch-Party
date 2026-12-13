import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { musicApi } from '@/services/api/musicApi'
import { roomApi } from '@/services/api/roomApi'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'
import { fire, setMedia, stubMediaMethods } from '@/test/fakeMediaElement'
import { fakeRoomSockets, resetFakeRoomSockets } from '@/test/fakeRoomSocket'
import { GUEST, MEMBER, renderApp } from '@/test/renderApp'

// The music room's player: the song that is playing, its controls, the queue, lyrics and people
// panels, and that nothing but a change of song ever replaces the player. The queue comes from
// the room's details; here a test puts it there. How the room plays in step is in
// musicRoomSync.test.jsx; here a change of song is asked of the room, and the test answers as the
// server would.

vi.mock('@/services/api/roomApi')
vi.mock('@/services/api/musicApi')
vi.mock('@/services/websocket/roomSocket', async (original) => {
  const { createFakeRoomSocket } = await import('@/test/fakeRoomSocket')
  return { ...(await original()), createRoomSocket: createFakeRoomSocket }
})

const ADDED_AT = '2026-12-08T10:00:00Z'
const SONGS = [
  {
    id: 't1',
    title: 'Midnight City',
    artist: 'M83',
    album: "Hurry Up, We're Dreaming",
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
  {
    id: 't3',
    title: 'Blinding Lights',
    artist: 'The Weeknd',
    source: {
      provider: 'SPOTIFY',
      url: 'https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b',
      providerId: '0VjIjW4GlUZAMYd2vXMi3b',
    },
    addedBy: MEMBER.id,
    addedByName: 'Asha',
    addedAt: ADDED_AT,
  },
]

const music = (queue = SONGS, currentTrackId = queue[0]?.id ?? null) => ({
  queue,
  currentTrackId,
  playing: false,
  positionMs: 0,
  playbackRate: 1,
  playbackVersion: 1,
  queueVersion: queue.length,
})

/** A music room hosted by Asha (MEMBER), with Gita (GUEST) in it. */
function room({ playbackControl = 'EVERYONE', music: state = music() } = {}) {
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
    serverTime: Date.now(),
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
  musicApi.lyrics.mockResolvedValue({ status: 'NOT_FOUND' })
})

/** The server's clock, compared with this device's. */
const SERVER_AHEAD_MS = 7_000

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

const MUSIC_TOPIC = '/topic/rooms/ABC234/music'
const TRACK_COMMANDS = '/app/rooms/ABC234/music/track'
const sentTo = (socket, destination) =>
  socket.sent.filter((message) => message.destination === destination).map(({ body }) => body)

/** The room's music changes (as the server announces it), here and in the room's details. */
function announce(socket, changes, type = 'MUSIC_TRACK_CHANGED') {
  const before = current.music
  current = {
    ...current,
    music: { ...before, playbackVersion: before.playbackVersion + 1, ...changes },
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

describe('the song that is playing', () => {
  it('shows the song, its credits and who added it, and loads it with an audio element', async () => {
    await enterRoom()

    expect(stage().getByRole('heading', { name: 'Midnight City' })).toBeVisible()
    expect(stage().getByText("M83 · Hurry Up, We're Dreaming")).toBeVisible()
    expect(stage().getByText('Added by Asha')).toBeVisible()
    expect(stage().getByText('Audio link')).toBeVisible()
    // The original file, played by the browser as it is
    expect(audio()).toHaveAttribute('src', 'https://cdn.example.com/midnight-city.mp3')
    expect(document.querySelector('video')).toBeNull()
  })

  it('plays and pauses', async () => {
    const { user } = await enterRoom()
    loaded()

    await user.click(stage().getByRole('button', { name: 'Play' }))
    expect(media.play).toHaveBeenCalledTimes(1)

    act(() => {
      setMedia(audio(), { paused: false })
      fire(audio(), 'playing')
    })
    await user.click(stage().getByRole('button', { name: 'Pause' }))
    expect(media.pause).toHaveBeenCalled()
  })

  it('shows where the song is, and seeks for a listener who may', async () => {
    await enterRoom()
    loaded()
    act(() => {
      setMedia(audio(), { currentTime: 75 })
      fire(audio(), 'timeupdate')
    })

    expect(stage().getByText('1:15')).toBeVisible()
    expect(stage().getByText('4:03')).toBeVisible()
    fireEvent.change(stage().getByRole('slider', { name: 'Seek' }), {
      target: { value: '120000' },
    })
    expect(audio().currentTime).toBe(120)
  })

  it('goes on to the next song and back, and "previous" restarts a song under way', async () => {
    const { user, socket } = await enterRoom()
    const first = audio()

    await user.click(stage().getByRole('button', { name: 'Next song' }))
    // Asked of the room, made from the state the listener has; it plays if the room was playing
    expect(sentTo(socket, TRACK_COMMANDS)).toEqual([{ trackId: 't2', version: 1 }])
    expect(stage().getByRole('heading', { name: 'Midnight City' })).toBeVisible()
    announce(socket, { currentTrackId: 't2' })
    expect(await stage().findByRole('heading', { name: 'Holiday recording' })).toBeVisible()
    // An upload is fetched from the backend
    expect(audio()).toHaveAttribute('src', 'http://localhost:8080/api/rooms/ABC234/music/file/7c9e')
    expect(first.isConnected).toBe(false)

    loaded(audio(), 61)
    act(() => {
      setMedia(audio(), { currentTime: 30 })
      fire(audio(), 'timeupdate')
    })
    await user.click(stage().getByRole('button', { name: 'Previous song' }))
    // Thirty seconds in: back to the start of this song (for everyone), not to the one before
    expect(stage().getByRole('heading', { name: 'Holiday recording' })).toBeVisible()
    expect(audio().currentTime).toBe(0)
    expect(sentTo(socket, '/app/rooms/ABC234/music/playback').at(-1)).toEqual({
      trackId: 't2',
      playing: false,
      positionMs: 0,
      version: 2,
    })
    expect(sentTo(socket, TRACK_COMMANDS)).toHaveLength(1)

    await user.click(stage().getByRole('button', { name: 'Previous song' }))
    expect(sentTo(socket, TRACK_COMMANDS).at(-1)).toEqual({ trackId: 't1', version: 2 })
    announce(socket, { currentTrackId: 't1' })
    expect(await stage().findByRole('heading', { name: 'Midnight City' })).toBeVisible()
  })

  it('plays a song picked from the queue, for everyone', async () => {
    const { user, socket } = await enterRoom()

    await user.click(screen.getByRole('button', { name: 'Play Holiday recording' }))
    expect(sentTo(socket, TRACK_COMMANDS)).toEqual([{ trackId: 't2', playing: true, version: 1 }])
    announce(socket, {
      currentTrackId: 't2',
      playing: true,
      positionMs: 0,
      updatedAt: Date.now() + SERVER_AHEAD_MS,
      updatedBy: GUEST.id,
    })
    expect(await stage().findByRole('heading', { name: 'Holiday recording' })).toBeVisible()
    loaded(audio(), 61)

    expect(media.play).toHaveBeenCalledTimes(1)
  })

  it('shows Spotify’s own player for a Spotify song, which plays at the device’s volume', async () => {
    const { socket } = await enterRoom()
    announce(socket, { currentTrackId: 't3' })

    expect(await stage().findByRole('heading', { name: 'Blinding Lights' })).toBeVisible()
    const mount = document.querySelector('[data-testid="music-player"]')
    expect(mount).toHaveAttribute('data-kind', 'spotify')
    expect(mount).not.toHaveClass('hidden')
    expect(audio()).toBeNull()
    expect(
      stage().getByText(
        /signed in to Spotify Premium in this browser,\s+and a 30-second preview for everyone else/,
      ),
    ).toBeVisible()
    expect(stage().getByRole('slider', { name: 'Volume' })).toBeDisabled()
  })

  it('shows YouTube’s player, visible, for a YouTube Music song', async () => {
    current = room({
      music: music([
        {
          ...SONGS[0],
          id: 'yt',
          title: 'Never Gonna Give You Up',
          source: {
            provider: 'YOUTUBE_MUSIC',
            url: 'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
            providerId: 'dQw4w9WgXcQ',
          },
        },
      ]),
    })
    await enterRoom()

    const mount = document.querySelector('[data-testid="music-player"]')
    expect(mount).toHaveAttribute('data-kind', 'youtube')
    // YouTube's rules: never hidden, at least 200 pixels high
    expect(mount).toHaveClass('min-h-[200px]')
    expect(stage().getByText('YouTube Music')).toBeVisible()
    expect(stage().getByRole('slider', { name: 'Volume' })).toBeEnabled()
  })

  it('says when a song cannot be played here, and can still skip past it', async () => {
    const unknown = {
      ...SONGS[0],
      id: 'sc',
      title: 'From somewhere else',
      source: { provider: 'SOUNDCLOUD', url: 'https://soundcloud.com/x/y' },
    }
    current = room({ music: music([SONGS[0], unknown], 'sc') })
    await enterRoom()

    expect(stage().getByRole('heading', { name: 'From somewhere else' })).toBeVisible()
    expect(stage().getByText("This song can't be played here yet.")).toBeVisible()
    expect(audio()).toBeNull()
    expect(stage().getByRole('button', { name: 'Play' })).toBeDisabled()
    expect(stage().getByRole('button', { name: 'Previous song' })).toBeEnabled()
  })
})

describe('the player stays put', () => {
  it('while panels change, messages arrive and people come and go', async () => {
    const { user, socket } = await enterRoom()
    const element = audio()
    const panels = screen.getByRole('tablist', { name: 'Lyrics, chat and people' })

    await user.click(within(panels).getByRole('tab', { name: /lyrics/i }))
    expect(await screen.findByText('No lyrics found')).toBeVisible()
    await user.click(within(panels).getByRole('tab', { name: /people/i }))
    expect(screen.getByText('2 of 4')).toBeVisible()

    act(() =>
      socket.emit('/topic/rooms/ABC234', {
        type: 'PARTICIPANT_JOINED',
        participant: { id: 'u-3', displayName: 'Ravi', guest: true, joinedAt: ADDED_AT },
      }),
    )
    expect(await screen.findByText('3 of 4')).toBeVisible()
    await user.click(within(panels).getByRole('tab', { name: /chat/i }))
    act(() =>
      socket.emit('/topic/rooms/ABC234/chat', {
        id: 'm-1',
        senderId: 'u-3',
        senderName: 'Ravi',
        text: 'great song',
        sentAt: Date.now(),
      }),
    )
    expect(await screen.findByText('great song')).toBeVisible()
    await user.click(within(panels).getByRole('tab', { name: /lyrics/i }))

    // The very same element, never reloaded
    expect(audio()).toBe(element)
    expect(element.isConnected).toBe(true)
    expect(media.load).not.toHaveBeenCalled()
  })
})

describe('the queue', () => {
  it('lists every song, marks the one playing, and says who added each', async () => {
    await enterRoom()

    const songs = within(screen.getByRole('list', { name: 'Songs in the queue' })).getAllByRole(
      'listitem',
    )
    expect(songs).toHaveLength(3)
    expect(songs[0]).toHaveAttribute('aria-current', 'true')
    expect(songs[1]).not.toHaveAttribute('aria-current')
    for (const text of [
      'Midnight City',
      "M83 · Hurry Up, We're Dreaming",
      'added by Asha',
      '4:03',
    ]) {
      expect(songs[0]).toHaveTextContent(text)
    }
    expect(songs[1]).toHaveTextContent('Holiday recording')
    expect(songs[1]).toHaveTextContent('added by Gita')
    expect(songs[1]).toHaveTextContent('1:01')
    // No length known: none shown
    expect(songs[2]).not.toHaveTextContent(/\d:\d\d/)
    expect(screen.getByRole('heading', { name: /up next/i })).toHaveTextContent('Up next 3 songs')
  })

  it('is empty in a new room, which says nothing is playing', async () => {
    current = room({ music: null }) // a room whose details carry no music yet
    const { user } = await enterRoom()

    expect(stage().getByRole('heading', { name: 'Nothing yet' })).toBeVisible()
    expect(screen.getByText('The queue is empty')).toBeVisible()
    // On the empty stage and above the queue
    expect(screen.getAllByRole('button', { name: 'Add song' })).toHaveLength(2)
    expect(audio()).toBeNull()

    await user.click(screen.getByRole('tab', { name: /lyrics/i }))
    expect(screen.getByText('No song playing')).toBeVisible()
  })
})

describe('who may control the music', () => {
  it('only the host, when the room says so; the volume is still each listener’s own', async () => {
    current = room({ playbackControl: 'HOST_ONLY' })
    await enterRoom(GUEST)
    loaded()

    expect(stage().getByRole('button', { name: 'Play' })).toBeDisabled()
    expect(stage().getByRole('button', { name: 'Next song' })).toBeDisabled()
    expect(stage().getByRole('slider', { name: 'Seek' })).toBeDisabled()
    expect(
      stage().getByText('Only the host controls the music. The volume is yours.'),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Play Holiday recording' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add song' })).toBeNull()

    fireEvent.change(stage().getByRole('slider', { name: 'Volume' }), { target: { value: '40' } })
    expect(audio().volume).toBeCloseTo(0.4)
    expect(JSON.parse(localStorage.getItem('watch-party.music-volume'))).toEqual({
      volume: 0.4,
      muted: false,
    })
  })

  it('the next song keeps the volume the listener chose', async () => {
    localStorage.setItem('watch-party.music-volume', JSON.stringify({ volume: 0.25, muted: true }))
    useMusicPlayerStore.getState().reset()
    const { socket } = await enterRoom()

    expect(audio().volume).toBeCloseTo(0.25)
    expect(audio().muted).toBe(true)
    announce(socket, { currentTrackId: 't2' })
    expect(await stage().findByRole('heading', { name: 'Holiday recording' })).toBeVisible()
    expect(audio().volume).toBeCloseTo(0.25)
    expect(audio().muted).toBe(true)
  })
})
