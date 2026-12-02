import { QueryClient } from '@tanstack/react-query'
import { beforeEach, describe, expect, it } from 'vitest'
import { roomKeys } from '@/features/rooms/roomKeys'
import { applyPlaybackState, playbackTopic } from './playbackCache'

const CODE = 'ABC234'
const SOURCE = { type: 'DIRECT_URL', url: 'https://example.com/a.mp4' }
const state = (version, extra = {}) => ({
  source: SOURCE,
  playing: false,
  positionMs: 0,
  playbackRate: 1,
  version,
  ...extra,
})

let queryClient
const room = () => queryClient.getQueryData(roomKeys.all(CODE))

beforeEach(() => {
  queryClient = new QueryClient()
})

describe('playbackTopic', () => {
  it("is the room's playback topic", () => {
    expect(playbackTopic(CODE)).toBe('/topic/rooms/ABC234/playback')
  })
})

describe('applyPlaybackState', () => {
  it('puts the state into the room, leaving the rest of the room alone', () => {
    queryClient.setQueryData(roomKeys.all(CODE), { code: CODE, name: 'Movie night' })

    applyPlaybackState(queryClient, CODE, state(1))

    expect(room()).toEqual({ code: CODE, name: 'Movie night', playback: state(1) })
  })

  it('replaces older state with newer state', () => {
    queryClient.setQueryData(roomKeys.all(CODE), { code: CODE, playback: state(3) })

    applyPlaybackState(queryClient, CODE, state(4, { playing: true }))

    expect(room().playback).toEqual(state(4, { playing: true }))
  })

  it('ignores a state the room already has (the answer and the broadcast of one change)', () => {
    const before = { code: CODE, playback: state(4) }
    queryClient.setQueryData(roomKeys.all(CODE), before)

    applyPlaybackState(queryClient, CODE, state(4))

    expect(room()).toBe(before) // not even a new object: nothing re-renders
  })

  it('ignores a state that arrives late, after a newer one', () => {
    queryClient.setQueryData(roomKeys.all(CODE), { code: CODE, playback: state(5) })

    applyPlaybackState(queryClient, CODE, state(4, { playing: true }))

    expect(room().playback).toEqual(state(5))
  })

  it('does nothing for a room that is not loaded', () => {
    applyPlaybackState(queryClient, CODE, state(1))

    expect(room()).toBeUndefined()
  })
})
