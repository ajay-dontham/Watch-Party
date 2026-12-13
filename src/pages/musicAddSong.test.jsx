import { act, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { musicApi } from '@/services/api/musicApi'
import { roomApi } from '@/services/api/roomApi'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'
import { stubMediaMethods } from '@/test/fakeMediaElement'
import { fakeRoomSockets, resetFakeRoomSockets } from '@/test/fakeRoomSocket'
import { GUEST, MEMBER, renderApp } from '@/test/renderApp'

// Adding songs to a music room from links, and the queue following what others add.

vi.mock('@/services/api/roomApi')
vi.mock('@/services/api/musicApi')
vi.mock('@/services/websocket/roomSocket', async (original) => {
  const { createFakeRoomSocket } = await import('@/test/fakeRoomSocket')
  return { ...(await original()), createRoomSocket: createFakeRoomSocket }
})

const SPOTIFY_LINK = 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=x'
const SPOTIFY_TRACK = {
  id: 'track-1',
  title: 'Never Gonna Give You Up',
  artworkUrl: 'https://image-cdn-ak.spotifycdn.com/image/ab67',
  source: {
    provider: 'SPOTIFY',
    url: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
    providerId: '4cOdK2wGLETKBW3PvgPWqT',
  },
  addedBy: GUEST.id,
  addedByName: GUEST.displayName,
  addedAt: '2026-12-09T10:00:00Z',
}

const music = (queue = [], versions = {}) => ({
  queue,
  currentTrackId: queue[0]?.id ?? null,
  playing: false,
  positionMs: 0,
  playbackRate: 1,
  playbackVersion: queue.length ? 1 : 0,
  queueVersion: queue.length,
  ...versions,
})

function room({ playbackControl = 'EVERYONE' } = {}) {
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
    music: music(),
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
  musicApi.resolve.mockResolvedValue({
    provider: 'SPOTIFY',
    url: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
    playable: true,
    title: 'Never Gonna Give You Up',
    artworkUrl: 'https://image-cdn-ak.spotifycdn.com/image/ab67',
  })
  musicApi.addToQueue.mockResolvedValue(music([SPOTIFY_TRACK]))
})

async function enterRoom(viewer = GUEST) {
  const view = renderApp('/music/ABC234', { as: viewer })
  await screen.findByRole('heading', { level: 1, name: 'Sunday chill' })
  await waitFor(() => expect(fakeRoomSockets.at(-1)?.connect).toHaveBeenCalled())
  const socket = fakeRoomSockets.at(-1)
  act(() => socket.open())
  await waitFor(() => expect(view.queryClient.isFetching()).toBe(0))
  return { ...view, socket }
}

/** How people put a link in: they paste it. */
async function pasteInto(user, input, text) {
  await user.click(input)
  await user.paste(text)
}

async function openDialog(user) {
  await user.click(screen.getAllByRole('button', { name: 'Add song' })[0])
  return within(await screen.findByRole('dialog', { name: 'Add a song' }))
}

describe('adding a song from a link', () => {
  it('shows what the link is, then adds it, and the room plays it', async () => {
    const { user } = await enterRoom()
    const dialog = await openDialog(user)

    await pasteInto(user, dialog.getByLabelText('Song link'), SPOTIFY_LINK)

    expect(await dialog.findByText('Never Gonna Give You Up')).toBeVisible()
    expect(dialog.getByText('Spotify')).toBeVisible()
    expect(musicApi.resolve).toHaveBeenCalledTimes(1) // once the link had stopped changing
    expect(musicApi.resolve).toHaveBeenCalledWith('ABC234', SPOTIFY_LINK, expect.anything())

    await user.click(dialog.getByRole('button', { name: 'Add to queue' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(musicApi.addToQueue).toHaveBeenCalledWith('ABC234', SPOTIFY_LINK)
    const stage = within(screen.getByRole('region', { name: 'Now playing' }))
    expect(stage.getByRole('heading', { name: 'Never Gonna Give You Up' })).toBeVisible()
    expect(stage.getByText(`Added by ${GUEST.displayName}`)).toBeVisible()
  })

  it('explains a song that cannot be played here, and offers to open it where it is', async () => {
    musicApi.resolve.mockResolvedValue({
      provider: 'JIOSAAVN',
      url: 'https://www.jiosaavn.com/song/tum-hi-ho/EToxUyFpcwQ',
      playable: false,
      reason:
        "JioSaavn songs can't be played here: JioSaavn does not let other sites play its music.",
    })
    const { user } = await enterRoom()
    const dialog = await openDialog(user)

    await user.type(
      dialog.getByLabelText('Song link'),
      'https://www.jiosaavn.com/song/tum-hi-ho/EToxUyFpcwQ',
    )

    expect(
      await dialog.findByText(/JioSaavn does not let other sites play its music/),
    ).toBeVisible()
    expect(dialog.getByRole('link', { name: 'Open in JioSaavn' })).toHaveAttribute(
      'href',
      'https://www.jiosaavn.com/song/tum-hi-ho/EToxUyFpcwQ',
    )
    expect(dialog.getByRole('link', { name: 'Open in JioSaavn' })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    )
    expect(dialog.getByRole('button', { name: 'Add to queue' })).toBeDisabled()
  })

  it('says what is wrong with a link the room cannot use', async () => {
    musicApi.resolve.mockRejectedValue(
      Object.assign(new Error('That link is not a song this room can play.'), { status: 400 }),
    )
    const { user } = await enterRoom()
    const dialog = await openDialog(user)

    await pasteInto(user, dialog.getByLabelText('Song link'), 'https://www.example.com/page')

    expect(await dialog.findByRole('alert')).toHaveTextContent(
      'That link is not a song this room can play.',
    )
    expect(dialog.getByRole('button', { name: 'Add to queue' })).toBeDisabled()
  })

  it('does not ask about something that is not a link', async () => {
    const { user } = await enterRoom()
    const dialog = await openDialog(user)

    await pasteInto(user, dialog.getByLabelText('Song link'), 'never gonna give you up')

    expect(await dialog.findByText('Paste a link that starts with https://')).toBeVisible()
    expect(musicApi.resolve).not.toHaveBeenCalled()
  })

  it('stays open and explains when adding is refused', async () => {
    musicApi.addToQueue.mockRejectedValue(
      Object.assign(new Error('You just added that song'), { status: 409 }),
    )
    const { user } = await enterRoom()
    const dialog = await openDialog(user)
    await pasteInto(user, dialog.getByLabelText('Song link'), SPOTIFY_LINK)
    await dialog.findByText('Never Gonna Give You Up')

    await user.click(dialog.getByRole('button', { name: 'Add to queue' }))

    expect(await dialog.findByRole('alert')).toHaveTextContent('You just added that song')
    expect(screen.getByRole('dialog', { name: 'Add a song' })).toBeVisible()
  })

  it('is not offered to someone who may not add songs', async () => {
    current = room({ playbackControl: 'HOST_ONLY' })
    await enterRoom(GUEST)

    expect(screen.queryByRole('button', { name: 'Add song' })).toBeNull()
    expect(screen.getByText('The host adds the songs in this room. They show here.')).toBeVisible()
  })
})

describe('a Spotify link found on YouTube', () => {
  const MATCHES = [
    {
      videoId: 'dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      title: 'Rick Astley - Never Gonna Give You Up (Official Audio)',
      channel: 'Rick Astley',
      durationMs: 213_000,
      thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg',
    },
    {
      videoId: 'aaaaaaaaaaa',
      url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa',
      title: 'Never Gonna Give You Up (Live)',
      channel: 'Rick Astley',
      durationMs: 260_000,
      thumbnailUrl: 'https://i.ytimg.com/vi/aaaaaaaaaaa/mqdefault.jpg',
    },
  ]

  beforeEach(() => {
    musicApi.resolve.mockResolvedValue({
      provider: 'SPOTIFY',
      url: SPOTIFY_LINK,
      playable: true,
      title: 'Never Gonna Give You Up',
      youtubeMatches: MATCHES,
    })
  })

  it('offers its versions on YouTube, which play in full, the first picked', async () => {
    const { user } = await enterRoom()
    const dialog = await openDialog(user)
    await pasteInto(user, dialog.getByLabelText('Song link'), SPOTIFY_LINK)

    const choices = within(
      await dialog.findByRole('group', { name: 'Play the whole song from YouTube?' }),
    )
    expect(choices.getByRole('radio', { name: /Official Audio/ })).toBeChecked()
    expect(choices.getByRole('radio', { name: /Live/ })).not.toBeChecked()
    expect(choices.getByText('3:33')).toBeVisible()

    await user.click(choices.getByRole('radio', { name: /Live/ }))
    await user.click(dialog.getByRole('button', { name: 'Add the whole song from YouTube' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(musicApi.addToQueue).toHaveBeenCalledWith(
      'ABC234',
      'https://www.youtube.com/watch?v=aaaaaaaaaaa',
    )
  })

  it("can keep Spotify's preview instead", async () => {
    const { user } = await enterRoom()
    const dialog = await openDialog(user)
    await pasteInto(user, dialog.getByLabelText('Song link'), SPOTIFY_LINK)

    await user.click(await dialog.findByRole('button', { name: "Keep Spotify's preview" }))

    await waitFor(() => expect(musicApi.addToQueue).toHaveBeenCalledWith('ABC234', SPOTIFY_LINK))
  })

  it('without versions found, is added as it is', async () => {
    musicApi.resolve.mockResolvedValue({
      provider: 'SPOTIFY',
      url: SPOTIFY_LINK,
      playable: true,
      title: 'Never Gonna Give You Up',
    })
    const { user } = await enterRoom()
    const dialog = await openDialog(user)
    await pasteInto(user, dialog.getByLabelText('Song link'), SPOTIFY_LINK)

    await dialog.findByText('Never Gonna Give You Up')
    expect(dialog.queryByRole('group', { name: 'Play the whole song from YouTube?' })).toBeNull()
    expect(dialog.queryByRole('button', { name: "Keep Spotify's preview" })).toBeNull()
    expect(dialog.getByRole('button', { name: 'Add to queue' })).toBeEnabled()
  })
})

describe('songs others add', () => {
  it('arrive as they are added, and a late message never undoes a newer one', async () => {
    const { socket } = await enterRoom()
    const second = { ...SPOTIFY_TRACK, id: 'track-2', title: 'Second song', addedByName: 'Asha' }

    act(() =>
      socket.emit('/topic/rooms/ABC234/music', {
        type: 'MUSIC_QUEUE_UPDATED',
        music: music([SPOTIFY_TRACK, second], { queueVersion: 2 }),
      }),
    )
    act(() =>
      socket.emit('/topic/rooms/ABC234/music', {
        type: 'MUSIC_TRACK_CHANGED',
        music: music([SPOTIFY_TRACK], { queueVersion: 1 }),
      }),
    )

    const songs = within(await screen.findByRole('list', { name: 'Songs in the queue' }))
    expect(songs.getAllByRole('listitem')).toHaveLength(2)
    expect(songs.getByText('Second song')).toBeVisible()
  })
})
