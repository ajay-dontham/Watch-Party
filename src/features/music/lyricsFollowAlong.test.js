import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { resolveTrackSource } from '@/services/music/musicSources'
import { INITIAL_PLAYER_STATE } from '@/services/video/playerState'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'
import { lyricsFromResponse, useLyricsFollowAlong } from './lyrics'

const spotify = {
  id: 's1',
  title: 'Never Gonna Give You Up',
  source: { provider: 'SPOTIFY', type: 'TRACK', providerId: '4cOdK2wGLETKBW3PvgPWqT' },
}
const upload = {
  id: 'u1',
  title: 'Holiday recording',
  source: { provider: 'UPLOAD', url: '/api/rooms/ABC234/music/file/7c9e' },
}

const playerOf = (track, duration) =>
  act(() =>
    useMusicPlayerStore.setState({
      player: { ...INITIAL_PLAYER_STATE, duration },
      playerKey: resolveTrackSource(track).key,
    }),
  )

beforeEach(() => useMusicPlayerStore.getState().reset())

describe('whether timed lyrics follow the player', () => {
  it('always for songs the app plays itself', () => {
    const { result } = renderHook(() => useLyricsFollowAlong(upload))
    expect(result.current).toBe(true)
  })

  it('for Spotify, only once its player says it has the whole song, not the preview', () => {
    const { result } = renderHook(() => useLyricsFollowAlong(spotify))
    expect(result.current).toBe(false) // not known yet

    playerOf(spotify, 29.713) // the preview, as measured
    expect(result.current).toBe(false)

    playerOf(spotify, 213.1) // signed in to Premium: the whole song
    expect(result.current).toBe(true)

    playerOf(upload, 213.1) // another song's player says nothing about this one
    expect(result.current).toBe(false)
  })
})

describe('the backend’s answer', () => {
  it('keeps the artist the lyrics were matched to by title, and adds nothing otherwise', () => {
    const lines = [{ timeMs: 1000, text: 'A line' }]
    expect(
      lyricsFromResponse({
        status: 'SYNCED',
        lines,
        source: 'LRCLIB',
        matchedArtist: 'Rick Astley',
      }),
    ).toEqual({ status: 'synced', lines, source: 'LRCLIB', matchedArtist: 'Rick Astley' })
    expect(lyricsFromResponse({ status: 'PLAIN', plain: 'Words', source: 'LRCLIB' })).toEqual({
      status: 'plain',
      text: 'Words',
      source: 'LRCLIB',
    })
  })
})
