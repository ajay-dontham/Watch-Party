import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { roomKeys } from '@/features/rooms/roomKeys'
import { applyMusicPlayback, applyMusicState, isNewerMusic } from './musicCache'

const state = (queueVersion, playbackVersion, extra = {}) => ({
  queue: [],
  currentTrackId: null,
  queueVersion,
  playbackVersion,
  ...extra,
})

describe('which music state is newer', () => {
  it('is the one that moved on in either version and back in neither', () => {
    expect(isNewerMusic(state(1, 1), state(2, 1))).toBe(true)
    expect(isNewerMusic(state(1, 1), state(1, 2))).toBe(true)
    expect(isNewerMusic(state(1, 1), state(1, 1))).toBe(false) // the same change, twice
    expect(isNewerMusic(state(2, 1), state(1, 2))).toBe(false) // cannot be: not taken
    expect(isNewerMusic(state(3, 3), state(2, 3))).toBe(false) // late
    expect(isNewerMusic(undefined, state(0, 0))).toBe(true)
    expect(isNewerMusic(state(1, 1), undefined)).toBe(false)
  })
})

describe('putting music into the cached room', () => {
  it('keeps the newest, whatever order states arrive in', () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(roomKeys.all('ABC234'), { code: 'ABC234', music: state(1, 1) })

    applyMusicState(queryClient, 'ABC234', state(3, 1, { currentTrackId: 'newest' }))
    applyMusicState(queryClient, 'ABC234', state(2, 1, { currentTrackId: 'late' }))

    expect(queryClient.getQueryData(roomKeys.all('ABC234')).music.currentTrackId).toBe('newest')
  })

  it('leaves a room that is not cached alone', () => {
    const queryClient = new QueryClient()
    applyMusicState(queryClient, 'ABC234', state(1, 1))
    expect(queryClient.getQueryData(roomKeys.all('ABC234'))).toBeUndefined()
  })
})

describe('putting a playback (without the queue) into the cached room', () => {
  const queue = [{ id: 'a' }, { id: 'b' }]
  const cachedRoom = () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(roomKeys.all('ABC234'), {
      code: 'ABC234',
      music: state(4, 2, { queue, currentTrackId: 'a', playing: false }),
    })
    return queryClient
  }
  const music = (queryClient) => queryClient.getQueryData(roomKeys.all('ABC234')).music

  it('changes the playback and keeps the queue', () => {
    const queryClient = cachedRoom()

    const missed = applyMusicPlayback(queryClient, 'ABC234', {
      currentTrackId: 'b',
      playing: true,
      positionMs: 0,
      playbackVersion: 3,
      queueVersion: 4,
    })

    expect(missed).toBe(false)
    expect(music(queryClient)).toMatchObject({
      queue,
      currentTrackId: 'b',
      playing: true,
      playbackVersion: 3,
      queueVersion: 4,
    })
  })

  it('ignores a playback that is not newer', () => {
    const queryClient = cachedRoom()

    applyMusicPlayback(queryClient, 'ABC234', {
      playing: true,
      playbackVersion: 2,
      queueVersion: 4,
    })

    expect(music(queryClient).playing).toBe(false)
  })

  it('says when it goes with a queue this page does not have: a change to it was missed', () => {
    const queryClient = cachedRoom()

    const missed = applyMusicPlayback(queryClient, 'ABC234', {
      currentTrackId: 'a',
      playing: true,
      playbackVersion: 3,
      queueVersion: 6,
    })

    expect(missed).toBe(true)
    // The playback is taken; the queue (and its version) are the page's until it asks again
    expect(music(queryClient)).toMatchObject({ playing: true, playbackVersion: 3, queueVersion: 4 })
  })
})
