import { beforeEach, describe, expect, it } from 'vitest'
import { resolveTrackSource } from '@/services/music/musicSources'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'
import { activeLineIndex } from './lyrics'
import {
  creditsOf,
  EMPTY_MUSIC,
  indexOfTrack,
  musicOf,
  providerLabel,
  trackHue,
} from './musicState'

describe('music state', () => {
  it('is an empty queue for a room that has none yet', () => {
    expect(musicOf({ code: 'ABC234' })).toBe(EMPTY_MUSIC)
    expect(musicOf(undefined).queue).toEqual([])
    expect(indexOfTrack(EMPTY_MUSIC, null)).toBe(-1)
  })

  it('puts credits together from what is known', () => {
    expect(creditsOf({ artist: 'M83', album: 'Hurry Up' })).toBe('M83 · Hurry Up')
    expect(creditsOf({ artist: 'M83' })).toBe('M83')
    expect(creditsOf({ title: 'Recording' })).toBe('')
  })

  it('gives a song the same colour wherever it came from, and different songs different ones', () => {
    const song = { title: 'Midnight City', artist: 'M83' }
    expect(trackHue({ ...song, id: 'a' })).toBe(trackHue({ ...song, id: 'b' }))
    expect(trackHue(song)).not.toBe(trackHue({ title: 'Wait', artist: 'M83' }))
    expect(trackHue({ id: 'only-an-id' })).toBeGreaterThanOrEqual(0)
    expect(trackHue(song)).toBeLessThan(360)
  })

  it('names where a song comes from', () => {
    expect(providerLabel({ source: { provider: 'UPLOAD' } })).toBe('Uploaded file')
    expect(providerLabel({ source: { provider: 'SPOTIFY' } })).toBe('Spotify')
  })
})

describe('track sources', () => {
  it('plays uploads from the backend and audio links as they are', () => {
    expect(
      resolveTrackSource({
        id: 't1',
        source: { provider: 'UPLOAD', url: '/api/rooms/ABC234/music/file/1' },
      }),
    ).toEqual({
      kind: 'audio',
      url: 'http://localhost:8080/api/rooms/ABC234/music/file/1',
      key: 't1:upload:http://localhost:8080/api/rooms/ABC234/music/file/1',
      volumeControl: true,
    })
    expect(
      resolveTrackSource({
        id: 't2',
        source: { provider: 'DIRECT_URL', url: 'https://x.example/a.mp3' },
      }),
    ).toMatchObject({ kind: 'audio', url: 'https://x.example/a.mp3' })
  })

  it("plays YouTube and YouTube Music with YouTube's player, Spotify with Spotify's", () => {
    for (const provider of ['YOUTUBE', 'YOUTUBE_MUSIC']) {
      expect(
        resolveTrackSource({ id: 'y', source: { provider, url: 'x', providerId: 'dQw4w9WgXcQ' } }),
      ).toEqual({
        kind: 'youtube',
        videoId: 'dQw4w9WgXcQ',
        key: 'y:youtube:dQw4w9WgXcQ',
        volumeControl: true,
      })
    }
    expect(
      resolveTrackSource({
        id: 's',
        source: { provider: 'SPOTIFY', url: 'x', providerId: '4cOdK2wGLETKBW3PvgPWqT' },
      }),
    ).toEqual({
      kind: 'spotify',
      trackId: '4cOdK2wGLETKBW3PvgPWqT',
      key: 's:spotify:4cOdK2wGLETKBW3PvgPWqT',
      // Spotify's player has no volume to set from here
      volumeControl: false,
    })
  })

  it('has no player for a provider this app does not know', () => {
    expect(resolveTrackSource({ id: 't3', source: { provider: 'SOUNDCLOUD', url: 'x' } })).toEqual({
      kind: null,
      key: 't3:SOUNDCLOUD',
    })
    expect(resolveTrackSource(null)).toBeNull()
  })

  it('loads the same song twice in a queue as two players', () => {
    const source = { provider: 'DIRECT_URL', url: 'https://x.example/a.mp3' }
    expect(resolveTrackSource({ id: 'a', source }).key).not.toBe(
      resolveTrackSource({ id: 'b', source }).key,
    )
  })
})

describe('timed lyrics', () => {
  const lines = [{ timeMs: 1000 }, { timeMs: 4000 }, { timeMs: 9000 }]

  it('finds the line that has started last', () => {
    expect(activeLineIndex(lines, 0)).toBe(-1)
    expect(activeLineIndex(lines, 1000)).toBe(0)
    expect(activeLineIndex(lines, 8999)).toBe(1)
    expect(activeLineIndex(lines, 60_000)).toBe(2)
    expect(activeLineIndex([], 5000)).toBe(-1)
  })
})

describe("the listener's volume", () => {
  beforeEach(() => useMusicPlayerStore.getState().reset())

  it('is kept for the next visit', () => {
    useMusicPlayerStore.getState().setVolume(0.3)
    useMusicPlayerStore.getState().setMuted(true)

    useMusicPlayerStore.getState().reset()
    expect(useMusicPlayerStore.getState()).toMatchObject({ volume: 0.3, muted: true })
  })

  it('unmutes when turned up, and stays within 0 and 1', () => {
    useMusicPlayerStore.getState().setMuted(true)
    useMusicPlayerStore.getState().setVolume(1.7)
    expect(useMusicPlayerStore.getState()).toMatchObject({ volume: 1, muted: false })
  })

  it('falls back to full volume when what was kept cannot be read', () => {
    localStorage.setItem('watch-party.music-volume', '{not json')
    useMusicPlayerStore.getState().reset()
    expect(useMusicPlayerStore.getState()).toMatchObject({ volume: 1, muted: false })
  })
})
