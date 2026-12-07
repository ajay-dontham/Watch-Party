import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoomSocket } from './roomSocket'

// A stand-in for the STOMP library: records what the code under test asks of it, and lets a
// test play the server's part (accept the connection, deliver messages, drop the socket).
const stomp = vi.hoisted(() => ({ clients: [] }))

vi.mock('@stomp/stompjs', () => ({
  TickerStrategy: { Interval: 'interval', Worker: 'worker' },
  Client: class FakeStompClient {
    constructor(config) {
      Object.assign(this, config)
      this.active = false
      this.connected = false
      this.subscriptions = []
      this.published = []
      this.connectHeaders = {}
      stomp.clients.push(this)
    }
    activate() {
      this.active = true
    }
    deactivate() {
      this.active = false
      this.connected = false
      return Promise.resolve()
    }
    subscribe(destination, callback) {
      const subscription = { destination, callback, unsubscribe: vi.fn() }
      this.subscriptions.push(subscription)
      return subscription
    }
    publish(frame) {
      this.published.push(frame)
    }

    // ---- the server's part ----
    async accept() {
      await this.beforeConnect()
      this.connected = true
      this.subscriptions = [] // a new connection starts without subscriptions
      this.onConnect()
    }
    deliver(destination, body) {
      this.subscriptions
        .filter((subscription) => subscription.destination === destination)
        .forEach((subscription) =>
          subscription.callback({ body: typeof body === 'string' ? body : JSON.stringify(body) }),
        )
    }
    drop(code = 1006) {
      this.connected = false
      this.onWebSocketClose({ code })
    }
    reject(message) {
      this.onStompError({ headers: { message } })
      this.drop(1002)
    }
  },
}))

const TOPIC = '/topic/rooms/ABC234'

function setup({
  getAccessToken = vi.fn().mockResolvedValue('token-1'),
  renewAccessToken = vi.fn().mockResolvedValue('renewed-token'),
} = {}) {
  const statuses = []
  const onConnected = vi.fn()
  const onEnded = vi.fn()
  const socket = createRoomSocket({
    code: 'ABC234',
    getAccessToken,
    renewAccessToken,
    onStatusChange: (status) => statuses.push(status),
    onConnected,
    onEnded,
  })
  return {
    socket,
    client: stomp.clients.at(-1),
    statuses,
    onConnected,
    onEnded,
    getAccessToken,
    renewAccessToken,
  }
}

beforeEach(() => {
  stomp.clients.length = 0
})

describe('connecting', () => {
  it('authenticates in the CONNECT frame, never in the address', async () => {
    const { socket, client, statuses, onConnected } = setup()

    socket.connect()
    expect(client.active).toBe(true)
    await client.accept()

    expect(client.brokerURL).toBe('ws://localhost:8080/ws')
    expect(client.connectHeaders).toEqual({ Authorization: 'Bearer token-1', room: 'ABC234' })
    expect(statuses).toEqual(['connecting', 'connected'])
    expect(onConnected).toHaveBeenCalledTimes(1)
  })

  it('sends heartbeats and reconnects quickly, as the backend expects', () => {
    const { client } = setup()

    expect(client.heartbeatIncoming).toBe(10_000)
    expect(client.heartbeatOutgoing).toBe(10_000)
    expect(client.reconnectDelay).toBeLessThanOrEqual(5_000)
  })

  it('sends heartbeats from a worker where there is one, which a background tab does not slow down', () => {
    expect(setup().client.heartbeatStrategy).toBe('interval') // none here (tests)

    vi.stubGlobal('Worker', class {})
    try {
      expect(setup().client.heartbeatStrategy).toBe('worker')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('only starts once however often it is asked', () => {
    const { socket, client } = setup()
    const activate = vi.spyOn(client, 'activate')

    socket.connect()
    socket.connect()

    expect(activate).toHaveBeenCalledTimes(1)
  })
})

describe('subscriptions', () => {
  it('delivers parsed messages to every listener through a single broker subscription', async () => {
    const { socket, client } = setup()
    const first = vi.fn()
    const second = vi.fn()
    socket.subscribe(TOPIC, first) // before the connection is up
    socket.connect()
    await client.accept()
    socket.subscribe(TOPIC, second) // and after

    client.deliver(TOPIC, { type: 'HOST_ONLINE' })

    expect(client.subscriptions).toHaveLength(1)
    expect(first).toHaveBeenCalledWith({ type: 'HOST_ONLINE' })
    expect(second).toHaveBeenCalledWith({ type: 'HOST_ONLINE' })
  })

  it('stops delivering to a listener that unsubscribed, and leaves the broker when none remain', async () => {
    const { socket, client } = setup()
    const first = vi.fn()
    const second = vi.fn()
    const stopFirst = socket.subscribe(TOPIC, first)
    const stopSecond = socket.subscribe(TOPIC, second)
    socket.connect()
    await client.accept()
    const [subscription] = client.subscriptions

    stopFirst()
    client.deliver(TOPIC, { n: 1 })
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
    expect(subscription.unsubscribe).not.toHaveBeenCalled()

    stopSecond()
    expect(subscription.unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('ignores a message it cannot parse without disturbing later ones', async () => {
    const { socket, client } = setup()
    const handler = vi.fn()
    socket.subscribe(TOPIC, handler)
    socket.connect()
    await client.accept()

    client.deliver(TOPIC, 'not json')
    client.deliver(TOPIC, { ok: true })

    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler).toHaveBeenCalledWith({ ok: true })
  })
})

describe('losing the connection', () => {
  it('reports reconnecting, then resubscribes once per destination with a fresh token', async () => {
    const getAccessToken = vi.fn().mockResolvedValueOnce('token-1').mockResolvedValueOnce('token-2')
    const { socket, client, statuses, onConnected, onEnded } = setup({ getAccessToken })
    const handler = vi.fn()
    socket.subscribe(TOPIC, handler)
    socket.subscribe('/topic/rooms/ABC234/chat', vi.fn())
    socket.connect()
    await client.accept()

    client.drop()
    expect(statuses.at(-1)).toBe('reconnecting')
    expect(onEnded).not.toHaveBeenCalled()

    await client.accept() // the library reconnects by itself

    expect(statuses.at(-1)).toBe('connected')
    expect(client.connectHeaders.Authorization).toBe('Bearer token-2')
    expect(client.subscriptions.map((s) => s.destination).sort()).toEqual([
      '/topic/rooms/ABC234',
      '/topic/rooms/ABC234/chat',
    ])
    expect(onConnected).toHaveBeenCalledTimes(2)

    client.deliver(TOPIC, { type: 'HOST_ONLINE' })
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('keeps trying when a token could not be fetched because the network is down', async () => {
    const getAccessToken = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('offline'), { status: 0 }))
    const { socket, client, onEnded } = setup({ getAccessToken })
    socket.connect()

    await client.beforeConnect()
    client.reject('Missing or invalid token')

    expect(onEnded).not.toHaveBeenCalled()
    expect(client.active).toBe(true)
  })
})

describe('a token the server refuses', () => {
  it('is not offered again: the next attempt asks for a new one', async () => {
    const { socket, client, getAccessToken, renewAccessToken, onEnded } = setup()
    socket.connect()

    await client.accept()
    client.reject('Missing or invalid token')
    expect(onEnded).not.toHaveBeenCalled() // tried again, not given up

    await client.accept()
    expect(renewAccessToken).toHaveBeenCalledTimes(1)
    expect(client.connectHeaders.Authorization).toBe('Bearer renewed-token')

    // ...and only that once
    client.drop()
    await client.accept()
    expect(renewAccessToken).toHaveBeenCalledTimes(1)
    expect(getAccessToken).toHaveBeenCalledTimes(2)
  })
})

describe('ending for good', () => {
  it.each([
    [4000, 'room-closed'],
    [4001, 'left'],
  ])('stops when the server closes the socket with code %i', async (code, reason) => {
    const { socket, client, statuses, onEnded } = setup()
    socket.connect()
    await client.accept()

    client.drop(code)

    expect(onEnded).toHaveBeenCalledExactlyOnceWith(reason)
    expect(statuses.at(-1)).toBe('ended')
    expect(client.active).toBe(false) // no more reconnecting
  })

  it.each([
    ['Room not found', 'room-closed'],
    ['Join the room before connecting', 'left'],
  ])('stops when the server refuses the connection with "%s"', async (message, reason) => {
    const { socket, client, onEnded } = setup()
    socket.connect()
    await client.beforeConnect()

    client.reject(message)

    expect(onEnded).toHaveBeenCalledExactlyOnceWith(reason)
    expect(client.active).toBe(false)
  })

  it('stops when the viewer is no longer signed in', async () => {
    const getAccessToken = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('ended'), { status: 401 }))
    const { socket, client, onEnded } = setup({ getAccessToken })
    socket.connect()

    await client.beforeConnect()

    expect(onEnded).toHaveBeenCalledExactlyOnceWith('signed-out')
    expect(client.active).toBe(false)
  })

  it('goes quiet after being disconnected on purpose', async () => {
    const { socket, client, statuses, onEnded } = setup()
    const handler = vi.fn()
    socket.subscribe(TOPIC, handler)
    socket.connect()
    await client.accept()
    const before = statuses.length

    await socket.disconnect()
    client.onWebSocketClose({ code: 1000 })

    expect(client.active).toBe(false)
    expect(statuses).toHaveLength(before)
    expect(onEnded).not.toHaveBeenCalled()

    socket.connect() // and cannot be revived
    expect(client.active).toBe(false)
  })
})

describe('sending', () => {
  it('publishes JSON once connected, and reports false before that', async () => {
    const { socket, client } = setup()
    socket.connect()

    expect(socket.send('/app/rooms/ABC234/chat', { text: 'hi' })).toBe(false)
    expect(client.published).toHaveLength(0)

    await client.accept()

    expect(socket.send('/app/rooms/ABC234/chat', { text: 'hi' })).toBe(true)
    expect(client.published).toEqual([
      { destination: '/app/rooms/ABC234/chat', body: '{"text":"hi"}' },
    ])
  })
})

describe('messages the backend refuses', () => {
  const CHAT = '/app/rooms/ABC234/chat'
  const PLAYBACK = '/app/rooms/ABC234/playback'
  const TIME = '/app/rooms/ABC234/time'
  const REFUSALS = '/user/queue/errors'

  async function connected() {
    const view = setup()
    view.socket.connect()
    await view.client.accept()
    return view
  }

  it('are reported, with the reason, to whoever listens for the place sent to last', async () => {
    const { socket, client } = await connected()
    const chatRefused = vi.fn()
    const playbackRefused = vi.fn()
    socket.onRefused(CHAT, chatRefused)
    socket.onRefused(PLAYBACK, playbackRefused)

    socket.send(PLAYBACK, { playing: true, positionMs: 0 })
    socket.send(CHAT, { text: '' })
    client.deliver(REFUSALS, { message: 'text: Message cannot be empty' })

    expect(chatRefused).toHaveBeenCalledWith('text: Message cannot be empty')
    expect(playbackRefused).not.toHaveBeenCalled()

    socket.send(PLAYBACK, { playing: true, positionMs: 0 })
    client.deliver(REFUSALS, { message: 'Only the host can control playback in this room' })

    expect(playbackRefused).toHaveBeenCalledWith('Only the host can control playback in this room')
    expect(chatRefused).toHaveBeenCalledTimes(1)
  })

  it('are reported to the place the backend says the refused message went', async () => {
    const { socket, client } = await connected()
    const chatRefused = vi.fn()
    const playbackRefused = vi.fn()
    socket.onRefused(CHAT, chatRefused)
    socket.onRefused(PLAYBACK, playbackRefused)

    socket.send(PLAYBACK, { playing: true, positionMs: 0 })
    socket.send(CHAT, { text: 'hi' }) // sent last, but the refusal is about the playback command
    client.deliver(REFUSALS, {
      message: 'Someone else changed the playback at the same moment.',
      destination: PLAYBACK,
    })

    expect(playbackRefused).toHaveBeenCalledWith(
      'Someone else changed the playback at the same moment.',
    )
    expect(chatRefused).not.toHaveBeenCalled()

    client.deliver(REFUSALS, { message: 'Too fast', destination: TIME }) // nobody listens there
    expect(playbackRefused).toHaveBeenCalledTimes(1)
    expect(chatRefused).not.toHaveBeenCalled()
  })

  it('are not attributed to messages nobody expects a refusal for, such as clock requests', async () => {
    const { socket, client } = await connected()
    const playbackRefused = vi.fn()
    socket.onRefused(PLAYBACK, playbackRefused)

    socket.send(PLAYBACK, { playing: true, positionMs: 0 })
    socket.send(TIME, { clientTime: 1 })
    client.deliver(REFUSALS, { message: 'Choose a video first' })

    expect(playbackRefused).toHaveBeenCalledWith('Choose a video first')
  })

  it('go nowhere when nothing was sent', async () => {
    const { socket, client } = await connected()
    const chatRefused = vi.fn()
    socket.onRefused(CHAT, chatRefused)

    client.deliver(REFUSALS, { message: 'The message could not be processed' })

    expect(chatRefused).not.toHaveBeenCalled()
  })

  it('are listened for on one subscription, which ends with the last listener', async () => {
    const { socket, client } = await connected()

    const stopChat = socket.onRefused(CHAT, vi.fn())
    const stopPlayback = socket.onRefused(PLAYBACK, vi.fn())
    const subscriptions = client.subscriptions.filter(({ destination }) => destination === REFUSALS)
    expect(subscriptions).toHaveLength(1)

    stopChat()
    expect(subscriptions[0].unsubscribe).not.toHaveBeenCalled()
    stopPlayback()
    expect(subscriptions[0].unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('are still reported after a reconnection', async () => {
    const { socket, client } = await connected()
    const chatRefused = vi.fn()
    socket.onRefused(CHAT, chatRefused)

    client.drop()
    await client.accept()
    socket.send(CHAT, { text: 'x'.repeat(501) })
    client.deliver(REFUSALS, { message: 'text: Message cannot exceed 500 characters' })

    expect(chatRefused).toHaveBeenCalledWith('text: Message cannot exceed 500 characters')
  })

  it('stop being reported to a listener that stopped listening', async () => {
    const { socket, client } = await connected()
    const first = vi.fn()
    const second = vi.fn()
    const stopFirst = socket.onRefused(CHAT, first)
    socket.onRefused(CHAT, second)

    stopFirst()
    socket.send(CHAT, { text: '' })
    client.deliver(REFUSALS, { message: 'text: Message cannot be empty' })

    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })
})
