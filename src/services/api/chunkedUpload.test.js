import { AxiosError, CanceledError } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CHUNKED_UPLOAD, uploadInChunks } from './chunkedUpload'
import { api, isCancelled } from './client'

// The network is replaced by a function that plays the backend: each test decides what it does
// with each request (answer, refuse, fail, or never answer).

const CODE = 'ABC234'
const UPLOADS = `/api/rooms/${CODE}/video/upload`
const PLAYBACK = { source: { type: 'UPLOAD', url: '/api/rooms/ABC234/video/file/1' }, version: 3 }

let server
const originalAdapter = api.defaults.adapter

/** What the backend got: "method url" for each request. */
const requests = () => server.mock.calls.map(([config]) => `${config.method} ${config.url}`)
const chunkRequests = () => requests().filter((request) => request.includes('/chunks/'))

const ok = (config, data = {}) => ({ status: 200, data, headers: {}, config, statusText: '' })
const refuse = (config, status, detail = 'No') => {
  throw new AxiosError('refused', 'ERR', config, null, {
    status,
    data: { status, detail },
    headers: {},
    config,
  })
}
const networkError = (config) => {
  throw new AxiosError('Network Error', 'ERR_NETWORK', config)
}
/** Never answers; gives up only when the request is cancelled. */
const never = (config) =>
  new Promise((_, reject) => {
    config.signal?.addEventListener(
      'abort',
      () => reject(new CanceledError(undefined, undefined, config)),
      {
        once: true,
      },
    )
  })

/** A file of `size` bytes. */
const fileOf = (size, name = 'film.mp4') =>
  new File([new Uint8Array(size)], name, { type: 'video/mp4' })

/** The backend of a 10-byte file in chunks of 4 (4 + 4 + 2): the last chunk to arrive completes it. */
function backendFor({ chunkSize = 4, chunkCount = 3, onChunk } = {}) {
  const received = new Set()
  return (config) => {
    if (config.url === `${UPLOADS}/init`) {
      return ok(config, { uploadId: 'up-1', chunkSize, chunkCount })
    }
    const chunk = config.url.match(/\/chunks\/(\d+)$/)
    if (chunk) {
      const index = Number(chunk[1])
      const custom = onChunk?.(config, index)
      if (custom !== undefined) {
        return custom
      }
      received.add(index)
      return ok(config, {
        index,
        uploadedChunks: received.size,
        playback: received.size === chunkCount ? PLAYBACK : null,
      })
    }
    if (config.method === 'delete') {
      return ok(config)
    }
    throw new Error(`unexpected request ${config.method} ${config.url}`)
  }
}

beforeEach(() => {
  localStorage.clear()
  server = vi.fn()
  api.defaults.adapter = (config) => Promise.resolve().then(() => server(config))
})

afterEach(() => {
  api.defaults.adapter = originalAdapter
  vi.useRealTimers()
})

describe('uploadInChunks', () => {
  it('sends each chunk as the raw body of a PUT, and returns what the completing chunk answered', async () => {
    server.mockImplementation(backendFor())
    const progress = []

    const playback = await uploadInChunks({
      code: CODE,
      file: fileOf(10),
      title: 'Holiday',
      onProgress: (update) => progress.push(update),
    })

    expect(playback).toEqual(PLAYBACK)
    expect(requests()[0]).toBe(`post ${UPLOADS}/init`)
    expect(JSON.parse(server.mock.calls[0][0].data)).toEqual({
      filename: 'film.mp4',
      title: 'Holiday',
      size: 10,
    })
    expect(chunkRequests().sort()).toEqual(
      [0, 1, 2].map((index) => `put ${UPLOADS}/up-1/chunks/${index}`),
    )
    const chunk = server.mock.calls.find(([config]) => config.url.endsWith('/chunks/2'))[0]
    expect(chunk.headers['Content-Type']).toBe('application/octet-stream')
    expect(chunk.data.size).toBe(2) // the last chunk is shorter
    // Bytes, up to the whole file
    expect(progress[0]).toEqual({ loaded: 0, total: 10 })
    expect(progress.at(-1)).toEqual({ loaded: 10, total: 10 })
    expect(localStorage.length).toBe(0) // nothing left to resume
  })

  it('sends a chunk again after a network error, a server error or "too many at once"', async () => {
    vi.useFakeTimers()
    const failures = {
      0: [networkError],
      1: [(config) => refuse(config, 503)],
      2: [(config) => refuse(config, 429)],
    }
    server.mockImplementation(
      backendFor({ onChunk: (config, index) => failures[index]?.shift()?.(config) }),
    )

    const upload = uploadInChunks({ code: CODE, file: fileOf(10) })
    await vi.runAllTimersAsync()

    expect(await upload).toEqual(PLAYBACK)
    expect(chunkRequests()).toHaveLength(6) // each chunk twice
  })

  it('does not send a refused chunk again, stops the others, and says why', async () => {
    server.mockImplementation(
      backendFor({
        onChunk: (config, index) =>
          index === 0 ? refuse(config, 403, 'Only the host can choose the video') : never(config),
      }),
    )

    const error = await uploadInChunks({ code: CODE, file: fileOf(10) }).catch((e) => e)

    expect(error).toMatchObject({ status: 403, message: 'Only the host can choose the video' })
    expect(chunkRequests().filter((request) => request.endsWith('/chunks/0'))).toHaveLength(1)
    // The chunks still on their way were cancelled
    const others = server.mock.calls.filter(([config]) => /chunks\/[12]$/.test(config.url))
    expect(others.length).toBeGreaterThan(0)
    expect(others.every(([config]) => config.signal.aborted)).toBe(true)
  })

  it('gives up a chunk whose bytes stop moving, and sends it again', async () => {
    vi.useFakeTimers()
    let first = true
    server.mockImplementation(
      backendFor({
        onChunk: (config, index) => {
          if (index === 0 && first) {
            first = false
            config.onUploadProgress?.({ loaded: 1 })
            return never(config) // a dropped connection that nobody noticed
          }
          return undefined
        },
      }),
    )
    const progress = []

    const upload = uploadInChunks({
      code: CODE,
      file: fileOf(10),
      onProgress: (p) => progress.push(p.loaded),
    })
    await vi.advanceTimersByTimeAsync(
      CHUNKED_UPLOAD.stallTimeoutMs + CHUNKED_UPLOAD.retryDelayMs + 100,
    )

    expect(await upload).toEqual(PLAYBACK)
    expect(chunkRequests().filter((request) => request.endsWith('/chunks/0'))).toHaveLength(2)
    expect(progress.at(-1)).toBe(10) // the stalled try's byte was not counted twice
  })

  it('gets the result when the answer to the completing chunk was lost and it is sent again', async () => {
    vi.useFakeTimers()
    let lost = false
    server.mockImplementation(
      backendFor({
        chunkCount: 1,
        chunkSize: 10,
        onChunk: (config) => {
          if (!lost) {
            lost = true
            return networkError(config) // stored on the server, answer lost on the way
          }
          return ok(config, { index: 0, uploadedChunks: 1, playback: PLAYBACK }) // same answer again
        },
      }),
    )

    const upload = uploadInChunks({ code: CODE, file: fileOf(10) })
    await vi.runAllTimersAsync()

    expect(await upload).toEqual(PLAYBACK)
  })

  it('cancelling stops every chunk, tells the server, and forgets the upload', async () => {
    server.mockImplementation(backendFor({ onChunk: (config) => never(config) }))
    const controller = new AbortController()

    const upload = uploadInChunks({ code: CODE, file: fileOf(10), signal: controller.signal })
    await vi.waitFor(() => expect(chunkRequests().length).toBeGreaterThan(0))
    expect(localStorage.length).toBe(1)
    controller.abort()
    const error = await upload.catch((e) => e)

    expect(isCancelled(error)).toBe(true)
    await vi.waitFor(() => expect(requests()).toContain(`delete ${UPLOADS}/up-1`))
    expect(localStorage.length).toBe(0)
  })

  describe('resuming', () => {
    const file = fileOf(10)

    async function interruptedUpload() {
      // The first time, chunk 1 never gets through and the tab is closed
      server.mockImplementation(
        backendFor({ onChunk: (config, index) => (index === 1 ? never(config) : undefined) }),
      )
      const controller = new AbortController()
      uploadInChunks({ code: CODE, file, signal: undefined }).catch(() => {})
      await vi.waitFor(() => expect(chunkRequests()).toHaveLength(3))
      controller.abort()
      server.mockReset()
    }

    it('sends only the chunks the server does not have yet', async () => {
      await interruptedUpload()
      server.mockImplementation((config) =>
        config.method === 'get'
          ? ok(config, {
              uploadId: 'up-1',
              size: 10,
              chunkSize: 4,
              chunkCount: 3,
              receivedIndexes: [0, 2],
              complete: false,
            })
          : ok(config, { index: 1, uploadedChunks: 3, playback: PLAYBACK }),
      )

      expect(await uploadInChunks({ code: CODE, file })).toEqual(PLAYBACK)
      expect(requests()).toEqual([`get ${UPLOADS}/up-1`, `put ${UPLOADS}/up-1/chunks/1`])
    })

    it('finds out that an interrupted upload had in fact finished', async () => {
      await interruptedUpload()
      server.mockImplementation((config) =>
        ok(config, {
          uploadId: 'up-1',
          size: 10,
          chunkSize: 4,
          chunkCount: 3,
          receivedIndexes: [0, 1, 2],
          complete: true,
          playback: PLAYBACK,
        }),
      )

      expect(await uploadInChunks({ code: CODE, file })).toEqual(PLAYBACK)
      expect(requests()).toEqual([`get ${UPLOADS}/up-1`])
    })

    it('starts again when the server no longer has it', async () => {
      await interruptedUpload()
      const backend = backendFor()
      server.mockImplementation((config) =>
        config.method === 'get' ? refuse(config, 404) : backend(config),
      )

      expect(await uploadInChunks({ code: CODE, file })).toEqual(PLAYBACK)
      expect(requests()[1]).toBe(`post ${UPLOADS}/init`)
    })

    it('keeps it for later when the server cannot be reached to ask', async () => {
      await interruptedUpload()
      server.mockImplementation(networkError)

      const error = await uploadInChunks({ code: CODE, file }).catch((e) => e)

      expect(error.status).toBe(0)
      expect(localStorage.length).toBe(1) // still resumable next time
    })
  })

  describe('songs for a music room', () => {
    const MUSIC_UPLOADS = `/api/rooms/${CODE}/music/upload`
    const MUSIC = { queue: [{ id: 'song-1' }], queueVersion: 1, playbackVersion: 1 }

    /** A song's backend: the music upload addresses, every chunk checked against its digest. */
    function musicBackend({ damageOnce = null } = {}) {
      const received = new Set()
      let damaged = false
      return async (config) => {
        if (config.url === `${MUSIC_UPLOADS}/init`) {
          return ok(config, { uploadId: 'song-up', chunkSize: 4, chunkCount: 3 })
        }
        const chunk = config.url.match(/\/chunks\/(\d+)$/)
        if (chunk) {
          const index = Number(chunk[1])
          const bytes = new Uint8Array(await config.data.arrayBuffer())
          const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
          const expected = `sha-256=:${btoa(String.fromCharCode(...digest))}:`
          expect(config.headers['Content-Digest']).toBe(expected)
          if (index === damageOnce && !damaged) {
            damaged = true // the bytes were damaged on the way, once
            throw new AxiosError('refused', 'ERR', config, null, {
              status: 400,
              data: {
                status: 400,
                detail: 'Chunk 1 arrived damaged. Send it again.',
                code: 'CHUNK_DIGEST_MISMATCH',
              },
              headers: {},
              config,
            })
          }
          received.add(index)
          return ok(config, {
            index,
            playback: null,
            ...(received.size === 3 ? { music: MUSIC } : {}),
          })
        }
        throw new Error(`unexpected request ${config.method} ${config.url}`)
      }
    }

    const song = () =>
      new File([Uint8Array.from({ length: 10 }, (_, i) => i + 1)], 'song.flac', {
        type: 'audio/flac',
      })

    it('goes to the music upload, with what was read from the file, every chunk with its SHA-256', async () => {
      server.mockImplementation(musicBackend())

      const music = await uploadInChunks({
        code: CODE,
        file: song(),
        title: 'Strobe',
        target: 'music',
        details: { artist: 'deadmau5', durationMs: 637_000 },
        verifyChunks: true,
      })

      expect(music).toEqual(MUSIC)
      const init = server.mock.calls[0][0]
      expect(init.url).toBe(`${MUSIC_UPLOADS}/init`)
      expect(JSON.parse(init.data)).toEqual({
        filename: 'song.flac',
        title: 'Strobe',
        size: 10,
        artist: 'deadmau5',
        durationMs: 637_000,
      })
      expect(chunkRequests()).toHaveLength(3)
    })

    it('sends a chunk the server found damaged again', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      server.mockImplementation(musicBackend({ damageOnce: 1 }))

      const music = await uploadInChunks({
        code: CODE,
        file: song(),
        target: 'music',
        verifyChunks: true,
      })

      expect(music).toEqual(MUSIC)
      expect(chunkRequests().filter((request) => request.endsWith('/chunks/1'))).toHaveLength(2)
      vi.useRealTimers()
    })

    it('keeps songs and videos apart when remembering an upload to resume', async () => {
      server.mockImplementation((config) =>
        config.url === `${MUSIC_UPLOADS}/init`
          ? ok(config, { uploadId: 'song-up', chunkSize: 4, chunkCount: 3 })
          : never(config),
      )
      const controller = new AbortController()
      const pending = uploadInChunks({
        code: CODE,
        file: song(),
        target: 'music',
        signal: controller.signal,
      }).catch(() => {})

      await vi.waitFor(() => expect(chunkRequests().length).toBeGreaterThan(0))
      expect(Object.keys(localStorage)).toEqual([
        expect.stringMatching(/^watch-party\.upload:music:ABC234:song\.flac:10:/),
      ])
      controller.abort()
      await pending
    })
  })
})
