import { AxiosError } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authApi } from './authApi'
import { api, configureApiAuth } from './client'
import { roomApi } from './roomApi'

// What authApi and roomApi ask of the backend, and what they hand back. The network is
// replaced by a function: each test decides what the backend "answers".

let send
const originalAdapter = api.defaults.adapter

/** The request the code under test made: { method, url, data, ... }. */
const request = (index = 0) => {
  const config = send.mock.calls[index][0]
  return {
    ...config,
    method: config.method.toUpperCase(),
    data: typeof config.data === 'string' ? JSON.parse(config.data) : config.data,
  }
}

function backendAnswers(status, data = {}) {
  send.mockImplementation((config) => {
    const response = { status, data, headers: {}, config, statusText: '' }
    if (status >= 200 && status < 300) {
      return response
    }
    throw new AxiosError(`Request failed with status code ${status}`, 'ERR', config, null, response)
  })
}

beforeEach(() => {
  send = vi.fn()
  backendAnswers(200)
  api.defaults.adapter = (config) => Promise.resolve().then(() => send(config))
  configureApiAuth({ getAccessToken: () => 'token-1', refreshAccessToken: null })
})

afterEach(() => {
  api.defaults.adapter = originalAdapter
})

describe('authApi', () => {
  const ACCOUNT_SESSION = {
    accessToken: 'jwt-1',
    tokenType: 'Bearer',
    expiresIn: 900_000,
    userId: '3a28',
    displayName: 'Asha',
    email: 'asha@example.com',
    guest: false,
  }

  it('signs in with an email and password, and returns the session in one shape', async () => {
    backendAnswers(200, ACCOUNT_SESSION)

    const session = await authApi.login({ email: 'asha@example.com', password: 'secret' })

    expect(request()).toMatchObject({
      method: 'POST',
      url: '/api/auth/login',
      data: { email: 'asha@example.com', password: 'secret' },
    })
    expect(session).toEqual({
      accessToken: 'jwt-1',
      expiresIn: 900_000,
      user: { id: '3a28', displayName: 'Asha', email: 'asha@example.com', guest: false },
    })
  })

  it('enters as a guest, whose id the backend calls guestId', async () => {
    backendAnswers(200, {
      accessToken: 'jwt-2',
      expiresIn: 43_200_000,
      guestId: '9f0c',
      displayName: 'Gita',
    })

    const session = await authApi.guest({ displayName: 'Gita' })

    expect(request()).toMatchObject({ url: '/api/auth/guest', data: { displayName: 'Gita' } })
    expect(session.user).toEqual({ id: '9f0c', displayName: 'Gita', email: null, guest: true })
  })

  it('creates an account without signing in', async () => {
    backendAnswers(201, { message: 'User registered successfully', userId: '3a28' })

    const result = await authApi.register({
      displayName: 'Asha',
      email: 'asha@example.com',
      password: 'secret',
    })

    expect(request()).toMatchObject({
      url: '/api/auth/register',
      data: { displayName: 'Asha', email: 'asha@example.com', password: 'secret' },
    })
    expect(result).toEqual({ message: 'User registered successfully', userId: '3a28' })
  })

  it('renews the session from the cookie alone', async () => {
    backendAnswers(200, ACCOUNT_SESSION)

    const session = await authApi.refresh()

    expect(request()).toMatchObject({ method: 'POST', url: '/api/auth/refresh' })
    expect(request().data).toBeFalsy()
    expect(session.user.id).toBe('3a28')
  })

  it('signs out', async () => {
    backendAnswers(204)

    await expect(authApi.logout()).resolves.toBeUndefined()
    expect(request()).toMatchObject({ method: 'POST', url: '/api/auth/logout' })
  })

  it.each(['login', 'guest', 'register', 'refresh', 'logout'])(
    '%s lets the browser use the session cookie, and sends no access token',
    async (method) => {
      await authApi[method]({ displayName: 'x', email: 'x@example.com', password: 'x' })

      expect(request().withCredentials).toBe(true)
      expect(request().headers.Authorization).toBeUndefined()
    },
  )

  it("passes the backend's reason on when signing in fails", async () => {
    backendAnswers(401, { status: 401, detail: 'Invalid email or password' })

    await expect(authApi.login({ email: 'a@b.c', password: 'x' })).rejects.toMatchObject({
      status: 401,
      message: 'Invalid email or password',
    })
  })
})

describe('roomApi', () => {
  const ROOM = { code: 'ABC234', name: 'Movie night', participants: [] }
  const STATE = { playing: false, positionMs: 0, version: 2 }

  it('creates a room', async () => {
    backendAnswers(201, ROOM)

    const room = await roomApi.create({ name: 'Movie night', playbackControl: 'HOST_ONLY' })

    expect(request()).toMatchObject({
      method: 'POST',
      url: '/api/rooms',
      data: { name: 'Movie night', playbackControl: 'HOST_ONLY' },
    })
    expect(room).toEqual(ROOM)
  })

  it('joins, reads and leaves a room by its code', async () => {
    backendAnswers(200, ROOM)

    expect(await roomApi.join('ABC234')).toEqual(ROOM)
    expect(await roomApi.get('ABC234')).toEqual(ROOM)
    await expect(roomApi.leave('ABC234')).resolves.toBeUndefined()

    expect(request(0)).toMatchObject({ method: 'POST', url: '/api/rooms/ABC234/join' })
    expect(request(1)).toMatchObject({ method: 'GET', url: '/api/rooms/ABC234' })
    expect(request(2)).toMatchObject({ method: 'POST', url: '/api/rooms/ABC234/leave' })
  })

  it('sends the access token in a header, and no cookie', async () => {
    await roomApi.get('ABC234')

    expect(request().headers.Authorization).toBe('Bearer token-1')
    expect(request().withCredentials).toBeFalsy()
    expect(request().url).not.toContain('token')
  })

  it('never lets a code change the address it is put into', async () => {
    await roomApi.get('../auth/logout?x=1')

    expect(request().url).toBe('/api/rooms/..%2Fauth%2Flogout%3Fx%3D1')
  })

  it('can be told to give up on reading a room', async () => {
    const controller = new AbortController()

    await roomApi.get('ABC234', { signal: controller.signal })

    expect(request().signal).toBe(controller.signal)
  })

  it("sets the room's video from a link", async () => {
    backendAnswers(200, STATE)

    const state = await roomApi.setVideo('ABC234', { url: 'https://example.com/a.mp4', title: 'A' })

    expect(request()).toMatchObject({
      method: 'PUT',
      url: '/api/rooms/ABC234/video',
      data: { url: 'https://example.com/a.mp4', title: 'A' },
    })
    expect(state).toEqual(STATE)
  })

  describe('uploading a video', () => {
    const file = new File(['video bytes'], 'holiday.mp4', { type: 'video/mp4' })

    it('sends the file as a form, without a time limit', async () => {
      backendAnswers(200, STATE)

      const state = await roomApi.uploadVideo('ABC234', file, { title: 'Holiday' })

      const sent = send.mock.calls[0][0]
      expect(sent.method).toBe('post')
      expect(sent.url).toBe('/api/rooms/ABC234/video/upload')
      expect(sent.data).toBeInstanceOf(FormData)
      expect(sent.data.get('file')).toBe(file)
      expect(sent.data.get('title')).toBe('Holiday')
      expect(sent.timeout).toBe(0)
      expect(state).toEqual(STATE)
    })

    it('leaves the title out when there is none: the backend then uses the file name', async () => {
      await roomApi.uploadVideo('ABC234', file)

      expect(send.mock.calls[0][0].data.has('title')).toBe(false)
    })

    it('reports progress in bytes, and can be cancelled', async () => {
      const onProgress = vi.fn()
      const controller = new AbortController()

      await roomApi.uploadVideo('ABC234', file, { onProgress, signal: controller.signal })
      const sent = send.mock.calls[0][0]
      sent.onUploadProgress({ loaded: 250, total: 1000 })
      sent.onUploadProgress({ loaded: 300 }) // the browser does not always know the total

      expect(onProgress.mock.calls).toEqual([[{ loaded: 250, total: 1000 }]])
      expect(sent.signal).toBe(controller.signal)
    })

    it('sends a video bigger than the chunk threshold in chunks (see chunkedUpload.test.js)', async () => {
      send.mockImplementation((config) => {
        const data = config.url.endsWith('/upload/init')
          ? { uploadId: 'upload-1', chunkSize: 10 * 1024 * 1024, chunkCount: 1 }
          : { index: 0, uploadedChunks: 1, uploadedBytes: 9 * 1024 * 1024, playback: STATE }
        return Promise.resolve({ status: 200, data, headers: {}, config, statusText: '' })
      })
      const file = new File([new Uint8Array(9 * 1024 * 1024)], 'holiday.mp4', { type: 'video/mp4' })

      const state = await roomApi.uploadVideo('ABC234', file)

      expect(send.mock.calls.map(([config]) => `${config.method} ${config.url}`)).toEqual([
        'post /api/rooms/ABC234/video/upload/init',
        'put /api/rooms/ABC234/video/upload/upload-1/chunks/0',
      ])
      expect(state).toEqual(STATE)
    })
  })

  it("passes the backend's reason on when it refuses", async () => {
    backendAnswers(409, { status: 409, detail: 'Room is full' })

    await expect(roomApi.join('ABC234')).rejects.toMatchObject({
      status: 409,
      message: 'Room is full',
    })
  })

  it('creates a music room, and joins a room only as the type asked for', async () => {
    backendAnswers(201, { ...ROOM, type: 'MUSIC' })

    await roomApi.create({ name: 'Listening party', playbackControl: 'EVERYONE', type: 'MUSIC' })
    await roomApi.join('ABC234', { type: 'MUSIC' })
    await roomApi.join('ABC234')

    expect(request(0).data).toEqual({
      name: 'Listening party',
      playbackControl: 'EVERYONE',
      type: 'MUSIC',
    })
    expect(request(1)).toMatchObject({ url: '/api/rooms/ABC234/join', params: { type: 'MUSIC' } })
    // Without a type, no parameter: whichever room the code is for
    expect(request(2).params).toBeUndefined()
  })

  it('keeps what the backend said about a room of the other type', async () => {
    const problem = {
      status: 409,
      detail: 'This code belongs to a music room',
      code: 'ROOM_TYPE_MISMATCH',
      roomType: 'MUSIC',
    }
    backendAnswers(409, problem)

    await expect(roomApi.join('ABC234', { type: 'VIDEO' })).rejects.toMatchObject({
      status: 409,
      message: 'This code belongs to a music room',
      data: problem,
    })
  })
})
