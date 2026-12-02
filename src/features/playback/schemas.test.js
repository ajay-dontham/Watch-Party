import { describe, expect, it } from 'vitest'
import { uploadProblem, videoLinkSchema } from './schemas'

const file = (name, size) => ({ name, size })
const MB = 1024 * 1024

describe('videoLinkSchema', () => {
  const problem = (values) =>
    videoLinkSchema.safeParse({ title: '', ...values }).error?.issues[0].message

  it.each([
    'https://cdn.example.com/film.mp4',
    'http://192.168.1.20:8000/film.webm',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'HTTPS://EXAMPLE.COM/STREAM.M3U8',
  ])('accepts %s', (url) => {
    expect(problem({ url })).toBeUndefined()
  })

  it('trims what was pasted', () => {
    const parsed = videoLinkSchema.parse({ url: '  https://example.com/a.mp4\n', title: ' Film ' })

    expect(parsed).toEqual({ url: 'https://example.com/a.mp4', title: 'Film' })
  })

  it.each([
    ['', 'Paste a video link'],
    ['   ', 'Paste a video link'],
    ['example.com/film.mp4', 'Enter a link that starts with http:// or https://'],
    ['ftp://example.com/film.mp4', 'Enter a link that starts with http:// or https://'],
    ['javascript:alert(1)', 'Enter a link that starts with http:// or https://'],
    ['https://example.com/my film.mp4', 'Enter a link that starts with http:// or https://'],
    [`https://example.com/${'a'.repeat(2048)}`, 'That link is too long'],
  ])('rejects "%s"', (url, message) => {
    expect(problem({ url })).toBe(message)
  })

  it('limits the title to what the backend stores', () => {
    const url = 'https://example.com/a.mp4'

    expect(problem({ url, title: 'a'.repeat(200) })).toBeUndefined()
    expect(problem({ url, title: 'a'.repeat(201) })).toBe('Use 200 characters or fewer')
  })
})

describe('uploadProblem', () => {
  it.each(['film.mp4', 'film.M4V', 'clip.mov', 'clip.webm', 'my.holiday.MKV', 'old.ogv'])(
    'accepts %s',
    (name) => {
      expect(uploadProblem(file(name, 50 * MB))).toBeNull()
    },
  )

  it.each(['film.avi', 'notes.txt', 'film', 'mp4', 'film.mp4.exe'])(
    'rejects %s, which is not a supported video file',
    (name) => {
      expect(uploadProblem(file(name, 50 * MB))).toMatch(/^Choose a video file: MP4, M4V, MOV/)
    },
  )

  it('rejects an empty file', () => {
    expect(uploadProblem(file('film.mp4', 0))).toBe('That file is empty.')
  })

  it('accepts a file of exactly 2 GB and rejects a larger one', () => {
    expect(uploadProblem(file('film.mp4', 2048 * MB))).toBeNull()
    expect(uploadProblem(file('film.mp4', 2048 * MB + 1))).toBe(
      'That file is too large. The limit is 2 GB.',
    )
  })
})
