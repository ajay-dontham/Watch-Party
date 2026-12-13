import { describe, expect, it } from 'vitest'
import { resolveSource, videoName } from './sources'

describe('resolveSource', () => {
  it('plays a direct link in the browser, exactly as given', () => {
    const url = 'https://cdn.example.com/movies/film%20one.mp4?token=a1b2'

    expect(resolveSource({ type: 'DIRECT_URL', url, title: 'Film One' })).toEqual({
      kind: 'html5',
      url,
      title: 'Film One',
      key: `html5:${url}`,
    })
  })

  it.each([
    'https://streams.example.com/live/master.m3u8',
    'https://streams.example.com/live/MASTER.M3U8?session=42',
  ])('recognizes the HLS stream %s', (url) => {
    expect(resolveSource({ type: 'DIRECT_URL', url })).toMatchObject({ kind: 'hls', url })
  })

  it('does not mistake a file for a stream because of its query string', () => {
    const url = 'https://cdn.example.com/video.mp4?next=playlist.m3u8'

    expect(resolveSource({ type: 'DIRECT_URL', url }).kind).toBe('html5')
  })

  it('plays YouTube videos by their id', () => {
    expect(
      resolveSource({
        type: 'YOUTUBE',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        videoId: 'dQw4w9WgXcQ',
      }),
    ).toEqual({ kind: 'youtube', videoId: 'dQw4w9WgXcQ', title: null, key: 'youtube:dQw4w9WgXcQ' })
  })

  it('turns an upload path into an address on the backend', () => {
    const resolved = resolveSource({
      type: 'UPLOAD',
      url: '/api/rooms/ABC234/video/file/6f1c1f0e-2f0b-4d0a-9a43-0d6d5a1f7c11',
      title: 'Holiday trip',
    })

    expect(resolved).toMatchObject({
      kind: 'html5',
      url: 'http://localhost:8080/api/rooms/ABC234/video/file/6f1c1f0e-2f0b-4d0a-9a43-0d6d5a1f7c11',
      title: 'Holiday trip',
    })
  })

  it('gives different videos different keys, and the same video the same key', () => {
    const a = resolveSource({ type: 'DIRECT_URL', url: 'https://example.com/a.mp4' })
    const again = resolveSource({
      type: 'DIRECT_URL',
      url: 'https://example.com/a.mp4',
      title: 'A',
    })
    const b = resolveSource({ type: 'DIRECT_URL', url: 'https://example.com/b.mp4' })

    expect(a.key).toBe(again.key)
    expect(a.key).not.toBe(b.key)
  })

  it('has nothing to play when the room has no video', () => {
    expect(resolveSource(undefined)).toBeNull()
    expect(resolveSource(null)).toBeNull()
  })
})

describe('videoName', () => {
  it('is the title when there is one', () => {
    expect(videoName({ type: 'YOUTUBE', videoId: 'aqz-KE-bpKQ', title: 'Big Buck Bunny' })).toBe(
      'Big Buck Bunny',
    )
  })

  it.each([
    [{ type: 'YOUTUBE', videoId: 'dQw4w9WgXcQ' }, 'YouTube video'],
    [{ type: 'UPLOAD', url: '/api/rooms/ABC234/video/file/6f1c' }, 'Uploaded video'],
    [
      { type: 'DIRECT_URL', url: 'https://www.streams.example/live/master.m3u8' },
      'Video from streams.example',
    ],
    [{ type: 'DIRECT_URL', url: 'not a link' }, 'Video'],
  ])('without a title, says where the video comes from: %j', (source, name) => {
    expect(videoName(source)).toBe(name)
  })
})
