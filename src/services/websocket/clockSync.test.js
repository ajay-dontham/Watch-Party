import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeRoomSocket } from '@/test/fakeRoomSocket'
import { createClockSync, TIME_REPLIES, timeDestination } from './clockSync'

const CODE = 'ABC234'
const SERVER_AHEAD_MS = 90_000 // the server's clock, compared with this device's

let socket
let onOffset
let clock

const requests = () =>
  socket.sent.filter(({ destination }) => destination === timeDestination(CODE))

/**
 * The server answers the request that was just sent; the answer takes `roundTrip` ms to get
 * back here. Requests go out every 300 ms from the start of a round.
 */
function answer(roundTrip, { request = requests().at(-1), halfwayError = 0 } = {}) {
  const { clientTime } = request.body
  // The server stamps the reply when the request arrives: half the round trip after it was sent
  const serverTime = clientTime + roundTrip / 2 + halfwayError + SERVER_AHEAD_MS
  vi.advanceTimersByTime(roundTrip)
  socket.emit(TIME_REPLIES, { clientTime, serverTime })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'))
  socket = createFakeRoomSocket({ code: CODE })
  socket.open()
  onOffset = vi.fn()
  clock = createClockSync({ socket, code: CODE, onOffset })
})

afterEach(() => {
  clock.stop()
  vi.useRealTimers()
})

describe('measuring', () => {
  it('asks the server for its time, saying when it asked', () => {
    clock.sync()

    expect(requests()).toEqual([
      { destination: '/app/rooms/ABC234/time', body: { clientTime: Date.now() } },
    ])
  })

  it('works out the offset from the reply, allowing for the time it travelled', () => {
    clock.sync()

    answer(80)

    expect(onOffset).toHaveBeenCalledWith(SERVER_AHEAD_MS)
  })

  it('takes several samples, a moment apart', () => {
    clock.sync()

    vi.advanceTimersByTime(5_000)

    expect(requests()).toHaveLength(5)
    const times = requests().map(({ body }) => body.clientTime)
    expect(times[1] - times[0]).toBe(300)
  })

  it('trusts the sample that travelled fastest: it can be off the least', () => {
    clock.sync()
    answer(400, { halfwayError: 150 }) // slow, and not symmetric: off by 150 ms
    expect(onOffset).toHaveBeenLastCalledWith(SERVER_AHEAD_MS + 150)

    vi.advanceTimersByTime(200) // the third request goes out
    answer(40, { halfwayError: 5 })
    expect(onOffset).toHaveBeenLastCalledWith(SERVER_AHEAD_MS + 5)

    vi.advanceTimersByTime(260) // the fourth
    answer(300, { halfwayError: -120 }) // slower again: ignored
    expect(onOffset).toHaveBeenLastCalledWith(SERVER_AHEAD_MS + 5)
    expect(onOffset).toHaveBeenCalledTimes(2)
  })

  it('does not report an estimate that has not changed', () => {
    clock.sync()
    answer(80)
    vi.advanceTimersByTime(59_920) // the next round starts
    answer(80)

    expect(onOffset).toHaveBeenCalledTimes(1)
  })

  it('ignores a reply it cannot use', () => {
    clock.sync()

    socket.emit(TIME_REPLIES, { clientTime: Date.now() + 5_000, serverTime: Date.now() }) // from the future
    socket.emit(TIME_REPLIES, { clientTime: Date.now() })
    socket.emit(TIME_REPLIES, {})

    expect(onOffset).not.toHaveBeenCalled()
  })
})

describe('keeping it up to date', () => {
  it('measures again every minute, and lets the new round replace the old estimate', () => {
    clock.sync()
    answer(20)
    expect(onOffset).toHaveBeenLastCalledWith(SERVER_AHEAD_MS)

    vi.advanceTimersByTime(59_980)
    expect(requests().length).toBeGreaterThan(5)
    // This device's clock has drifted; even a slower sample of the new round counts
    answer(200, { halfwayError: 40 })

    expect(onOffset).toHaveBeenLastCalledWith(SERVER_AHEAD_MS + 40)
  })

  it('starts a new round when asked again, after a reconnection', () => {
    clock.sync()
    vi.advanceTimersByTime(400)
    const before = requests().length

    clock.sync()
    vi.advanceTimersByTime(5_000)

    expect(requests()).toHaveLength(before + 5)
  })

  it('keeps its schedule while the connection is down', () => {
    socket.send = vi.fn(() => false)

    clock.sync()
    vi.advanceTimersByTime(61_000)

    expect(socket.send.mock.calls.length).toBeGreaterThan(5)
  })
})

describe('stopping', () => {
  it('sends nothing more and listens no more', () => {
    clock.sync()
    const { clientTime } = requests()[0].body

    clock.stop()
    vi.advanceTimersByTime(120_000)
    socket.emit(TIME_REPLIES, { clientTime, serverTime: clientTime + 1_000 })

    expect(requests()).toHaveLength(1)
    expect(onOffset).not.toHaveBeenCalled()
    expect(socket.listenerCount(TIME_REPLIES)).toBe(0)
  })
})
