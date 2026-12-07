import { AxiosError } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, configureApiAuth } from './client'
import { WAKE } from './serverWake'

// The network is replaced by a function: tests decide what each request "returns".
let send

function answer(status, data = {}) {
  return (config) => {
    const response = { status, data, headers: {}, config, statusText: '' }
    if (status >= 200 && status < 300) {
      return response
    }
    throw new AxiosError(`Request failed with status code ${status}`, 'ERR', config, null, response)
  }
}

const originalAdapter = api.defaults.adapter

beforeEach(() => {
  send = vi.fn(answer(200))
  api.defaults.adapter = (config) => Promise.resolve().then(() => send(config))
  configureApiAuth({ getAccessToken: () => null, refreshAccessToken: null })
})

afterEach(() => {
  api.defaults.adapter = originalAdapter
})

describe('api client', () => {
  it('sends the access token as a Bearer header', async () => {
    configureApiAuth({ getAccessToken: () => 'token-1' })

    await api.get('/api/rooms/ABC234')

    expect(send.mock.calls[0][0].headers.Authorization).toBe('Bearer token-1')
    expect(send.mock.calls[0][0].url).not.toContain('token-1')
  })

  it('sends no token on requests marked skipAuth, or when nobody is signed in', async () => {
    await api.get('/api/rooms/ABC234')
    configureApiAuth({ getAccessToken: () => 'token-1' })
    await api.post('/api/auth/login', {}, { skipAuth: true })

    expect(send.mock.calls[0][0].headers.Authorization).toBeUndefined()
    expect(send.mock.calls[1][0].headers.Authorization).toBeUndefined()
  })

  it('renews an expired token once and repeats the request', async () => {
    let token = 'expired'
    const refreshAccessToken = vi.fn(async () => {
      token = 'fresh'
      return token
    })
    configureApiAuth({ getAccessToken: () => token, refreshAccessToken })
    send.mockImplementationOnce(answer(401)).mockImplementationOnce(answer(200, { code: 'ABC234' }))

    const { data } = await api.get('/api/rooms/ABC234')

    expect(data).toEqual({ code: 'ABC234' })
    expect(refreshAccessToken).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[1][0].headers.Authorization).toBe('Bearer fresh')
  })

  it('gives up after one retry instead of looping', async () => {
    const refreshAccessToken = vi.fn(async () => 'fresh')
    configureApiAuth({ getAccessToken: () => 'expired', refreshAccessToken })
    send.mockImplementation(answer(401))

    await expect(api.get('/api/rooms/ABC234')).rejects.toMatchObject({ status: 401 })

    expect(refreshAccessToken).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('reports the original 401 when the session cannot be renewed', async () => {
    configureApiAuth({
      getAccessToken: () => 'expired',
      refreshAccessToken: vi.fn().mockRejectedValue(new ApiError({ status: 401, message: 'x' })),
    })
    send.mockImplementation(answer(401))

    const error = await api.get('/api/rooms/ABC234').catch((e) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(401)
    expect(error.message).toBe('Your session has ended. Please sign in again.')
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('does not try to renew for sign-in requests', async () => {
    const refreshAccessToken = vi.fn()
    configureApiAuth({ refreshAccessToken })
    send.mockImplementation(answer(401, { detail: 'Invalid email or password' }))

    await expect(api.post('/api/auth/login', {}, { skipAuth: true })).rejects.toMatchObject({
      status: 401,
      message: 'Invalid email or password',
    })
    expect(refreshAccessToken).not.toHaveBeenCalled()
  })

  it("turns the backend's problem details into a message for the user", async () => {
    send.mockImplementation(answer(409, { status: 409, title: 'Conflict', detail: 'Room is full' }))

    const error = await api.post('/api/rooms/ABC234/join').catch((e) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 409, message: 'Room is full' })
  })

  it('explains when the server cannot be reached', async () => {
    send.mockImplementation((config) => {
      throw new AxiosError('Network Error', 'ERR_NETWORK', config)
    })

    await expect(api.get('/api/rooms/ABC234')).rejects.toMatchObject({
      status: 0,
      message: "Can't reach the server. Check your connection and try again.",
    })
  })
})

describe('api client, with a server that may have gone to sleep', () => {
  // Only the clock's date is fake: moving it past the quiet period makes the server "asleep"
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + WAKE.quietMs)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('checks that the server is up before sending the request, which is sent once', async () => {
    configureApiAuth({ getAccessToken: () => 'token-1' })

    await api.post('/api/rooms', {})

    expect(send.mock.calls.map(([config]) => `${config.method} ${config.url}`)).toEqual([
      'get /actuator/health',
      'post /api/rooms',
    ])
    expect(send.mock.calls[0][0].headers.Authorization).toBeUndefined()
    expect(send.mock.calls[1][0].headers.Authorization).toBe('Bearer token-1')
  })

  it('adds the token that is current once the server is up, not the one from before the wait', async () => {
    let token = 'token-before'
    configureApiAuth({ getAccessToken: () => token })
    send.mockImplementationOnce((config) => {
      token = 'token-after' // renewed (or someone else signed in) while the request waited
      return answer(200)(config)
    })

    await api.get('/api/rooms/ABC234')

    expect(send.mock.calls[1][0].headers.Authorization).toBe('Bearer token-after')
  })

  it('counts an error answer to the check as the server being up', async () => {
    send
      .mockImplementationOnce(answer(503, { status: 'DOWN' }))
      .mockImplementationOnce(answer(200, { code: 'ABC234' }))

    const { data } = await api.get('/api/rooms/ABC234')

    expect(data).toEqual({ code: 'ABC234' })
    expect(send).toHaveBeenCalledTimes(2)
  })
})
