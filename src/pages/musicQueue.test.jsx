import { act, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/services/api/client'
import { musicApi } from '@/services/api/musicApi'
import { roomApi } from '@/services/api/roomApi'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'
import { stubMediaMethods } from '@/test/fakeMediaElement'
import { fakeRoomSockets, resetFakeRoomSockets } from '@/test/fakeRoomSocket'
import { GUEST, MEMBER, renderApp } from '@/test/renderApp'

// Managing a music room's queue: who sees which buttons, what each one asks of the room, and what
// the room's answer does. The test answers as the backend would.

vi.mock('@/services/api/roomApi')
vi.mock('@/services/api/musicApi')
vi.mock('@/services/websocket/roomSocket', async (original) => {
  const { createFakeRoomSocket } = await import('@/test/fakeRoomSocket')
  return { ...(await original()), createRoomSocket: createFakeRoomSocket }
})

const ADDED_AT = '2026-12-12T10:00:00Z'
const song = (id, title, addedBy, provider = 'DIRECT_URL') => ({
  id,
  title,
  source:
    provider === 'UPLOAD'
      ? { provider, url: `/api/rooms/ABC234/music/file/${id}` }
      : { provider, url: `https://cdn.example.com/${id}.mp3` },
  addedBy: addedBy.id,
  addedByName: addedBy.displayName,
  addedAt: ADDED_AT,
})

// Asha (MEMBER) hosts; Gita (GUEST) is in the room
const SONGS = [
  song('a', 'Alpha', MEMBER),
  song('b', 'Bravo', GUEST),
  song('c', 'Charlie', MEMBER, 'UPLOAD'),
  song('d', 'Delta', GUEST),
]

const music = (queue = SONGS, currentTrackId = 'a') => ({
  queue,
  currentTrackId,
  playing: false,
  positionMs: 0,
  playbackRate: 1,
  updatedAt: Date.now(),
  playbackVersion: 1,
  queueVersion: queue.length,
})

function room({ playbackControl = 'EVERYONE', queueControl = 'EVERYONE', state = music() } = {}) {
  return {
    code: 'ABC234',
    name: 'Sunday chill',
    type: 'MUSIC',
    hostId: MEMBER.id,
    hostName: MEMBER.displayName,
    createdAt: '2026-12-01T10:00:00Z',
    playbackControl,
    ...(queueControl ? { queueControl } : {}),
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

beforeEach(() => {
  resetFakeRoomSockets()
  stubMediaMethods()
  useMusicPlayerStore.getState().reset()
  current = room()
  roomApi.join.mockImplementation(async () => current)
  roomApi.get.mockImplementation(async () => current)
  roomApi.leave.mockResolvedValue()
})

async function enterRoom(viewer) {
  const view = renderApp('/music/ABC234', { as: viewer })
  await screen.findByRole('heading', { level: 1, name: 'Sunday chill' })
  await waitFor(() => expect(fakeRoomSockets.at(-1)?.connect).toHaveBeenCalled())
  act(() => fakeRoomSockets.at(-1).open())
  await waitFor(() => expect(view.queryClient.isFetching()).toBe(0))
  return view
}

const queueList = () => within(screen.getByRole('list', { name: 'Songs in the queue' }))
const titles = () =>
  queueList()
    .getAllByRole('listitem')
    .map((item) =>
      item
        .querySelector('.font-medium')
        .textContent.replace(/^Play /, '')
        .trim(),
    )
const button = (name) => queueList().queryByRole('button', { name })

/** The backend's answer to a change: the room's music, with the queue in the given order. */
function answerWith(ids, currentTrackId = 'a') {
  const queue = ids.map((id) => SONGS.find((track) => track.id === id))
  return { ...music(queue, currentTrackId), queueVersion: 10 }
}

describe('the host', () => {
  it('can move every song up and down, and remove any', async () => {
    await enterRoom(MEMBER)

    for (const title of ['Alpha', 'Bravo', 'Charlie', 'Delta']) {
      expect(button(`Remove ${title}`)).toBeEnabled()
    }
    expect(button('Move Alpha up')).toBeDisabled() // already at the top
    expect(button('Move Delta down')).toBeDisabled() // already at the bottom
    expect(button('Move Bravo up')).toBeEnabled()
  })

  it('moves a song down: after the song below it, and the queue follows the room', async () => {
    musicApi.moveInQueue.mockResolvedValue(answerWith(['a', 'c', 'b', 'd']))
    const { user } = await enterRoom(MEMBER)

    await user.click(button('Move Bravo down'))

    expect(musicApi.moveInQueue).toHaveBeenCalledWith('ABC234', 'b', 'c')
    await waitFor(() => expect(titles()).toEqual(['Alpha', 'Charlie', 'Bravo', 'Delta']))
  })

  it('moves the second song up to the top', async () => {
    musicApi.moveInQueue.mockResolvedValue(answerWith(['b', 'a', 'c', 'd']))
    const { user } = await enterRoom(MEMBER)

    await user.click(button('Move Bravo up'))
    expect(musicApi.moveInQueue).toHaveBeenCalledWith('ABC234', 'b', null)
    await waitFor(() => expect(titles()).toEqual(['Bravo', 'Alpha', 'Charlie', 'Delta']))

    // Up from the bottom: after the song two above it in the queue as it is now
    await user.click(button('Move Delta up'))
    expect(musicApi.moveInQueue).toHaveBeenLastCalledWith('ABC234', 'd', 'a')
  })

  it('removes a song from a link at once', async () => {
    musicApi.removeFromQueue.mockResolvedValue(answerWith(['a', 'c', 'd']))
    const { user } = await enterRoom(MEMBER)

    await user.click(button('Remove Bravo'))

    expect(musicApi.removeFromQueue).toHaveBeenCalledWith('ABC234', 'b')
    await waitFor(() => expect(titles()).toEqual(['Alpha', 'Charlie', 'Delta']))
  })

  it('is asked before an uploaded song goes, since its file goes with it', async () => {
    musicApi.removeFromQueue.mockResolvedValue(answerWith(['a', 'b', 'd']))
    const { user } = await enterRoom(MEMBER)

    await user.click(button('Remove Charlie'))
    const question = screen.getByRole('alertdialog', { name: 'Remove “Charlie”?' })
    expect(question).toHaveTextContent('its file is deleted with it')
    await user.click(within(question).getByRole('button', { name: 'Keep it' }))
    expect(musicApi.removeFromQueue).not.toHaveBeenCalled()

    await user.click(button('Remove Charlie'))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
    )
    expect(musicApi.removeFromQueue).toHaveBeenCalledWith('ABC234', 'c')
    await waitFor(() => expect(titles()).toEqual(['Alpha', 'Bravo', 'Delta']))
  })

  it('waits for one change to be answered before the next', async () => {
    let answer
    musicApi.moveInQueue.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    )
    const { user } = await enterRoom(MEMBER)

    await user.click(button('Move Bravo down'))

    expect(button('Move Charlie down')).toBeDisabled()
    expect(button('Remove Delta')).toBeDisabled()
    await act(async () => answer(answerWith(['a', 'c', 'b', 'd'])))
    await waitFor(() => expect(button('Remove Delta')).toBeEnabled())
  })
})

describe('someone who is not the host', () => {
  it('removes only the songs they added, and does not reorder', async () => {
    await enterRoom(GUEST)

    expect(button('Remove Bravo')).toBeEnabled()
    expect(button('Remove Delta')).toBeEnabled()
    expect(button('Remove Alpha')).toBeNull()
    expect(button('Remove Charlie')).toBeNull()
    expect(button('Move Bravo up')).toBeNull()
  })

  it('may suggest songs in a room where only the host plays them, but not remove the one playing', async () => {
    current = room({
      playbackControl: 'HOST_ONLY',
      queueControl: 'EVERYONE',
      state: music(SONGS, 'b'),
    })
    await enterRoom(GUEST)

    expect(
      screen.getByText('Hosted by Asha. Only the host controls the music. Everyone can add songs.'),
    ).toBeVisible()
    expect(screen.getAllByRole('button', { name: 'Add song' })).toHaveLength(1)
    // Theirs, but playing: removing it would skip it, and they may not
    expect(button('Remove Bravo')).toBeNull()
    expect(button('Remove Delta')).toBeEnabled()
    expect(button('Play Delta')).toBeNull()
  })

  it('in a room where only the host adds songs, sees the queue only', async () => {
    current = room({ queueControl: 'HOST_ONLY' })
    await enterRoom(GUEST)

    expect(
      screen.getByText('Hosted by Asha. Everyone can control the music. Only the host adds songs.'),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Add song' })).toBeNull()
    // They can still play one of them: controlling the music is allowed here
    expect(button('Play Delta')).toBeEnabled()
  })

  it('in a room from before the setting, adds songs if they may control the music', async () => {
    current = room({ playbackControl: 'HOST_ONLY', queueControl: null })
    await enterRoom(GUEST)

    expect(screen.queryByRole('button', { name: 'Add song' })).toBeNull()
    expect(screen.getByText(/Only the host adds songs\./)).toBeVisible()
  })
})

describe('when the room says no', () => {
  it('shows why, until dismissed', async () => {
    musicApi.moveInQueue.mockRejectedValue(
      new ApiError({
        status: 409,
        message: 'The queue changed: the song it was to follow is no longer in it.',
      }),
    )
    const { user } = await enterRoom(MEMBER)

    await user.click(button('Move Bravo down'))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The queue changed')
    await user.click(within(alert).getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText(/The queue changed/)).toBeNull()
  })

  it('a song removed already is not a problem: it is gone, as asked', async () => {
    musicApi.removeFromQueue.mockRejectedValue(
      new ApiError({ status: 404, message: 'That song is no longer in the queue.' }),
    )
    const { user } = await enterRoom(MEMBER)

    await user.click(button('Remove Bravo'))

    await waitFor(() => expect(musicApi.removeFromQueue).toHaveBeenCalled())
    expect(screen.queryByText('That song is no longer in the queue.')).toBeNull()
  })
})
