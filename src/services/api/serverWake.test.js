import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServerWake, WAKE } from './serverWake'

// The clock is fake: a test moves it forward to make a wait as long as it needs.

let check
let onWaitingChange

/** A check that gets no answer: as from a server that is still starting. */
const noAnswer = () => Promise.reject(Object.assign(new Error('Network Error'), { status: 0 }))
/** A check that gets an answer after `ms`. */
const answersAfter = (ms) => () => new Promise((resolve) => setTimeout(resolve, ms))

function serverWake() {
  return createServerWake({ check, onWaitingChange })
}

/** Whether `promise` has settled, once the promise callbacks already under way have run. */
async function isSettled(promise) {
  let settled = false
  promise.then(
    () => (settled = true),
    () => (settled = true),
  )
  for (let turn = 0; turn < 20; turn++) {
    await Promise.resolve()
  }
  return settled
}

beforeEach(() => {
  vi.useFakeTimers()
  check = vi.fn(answersAfter(100))
  onWaitingChange = vi.fn()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('serverWake', () => {
  it('lets requests go straight out while the server was heard from lately', async () => {
    const wake = serverWake()
    wake.heard()
    await vi.advanceTimersByTimeAsync(WAKE.quietMs - 1_000)

    await wake.ready()

    expect(check).not.toHaveBeenCalled()
  })

  it('checks that the server is there first, and holds requests until it answers', async () => {
    const wake = serverWake()

    const ready = wake.ready()
    expect(check).toHaveBeenCalledTimes(1)
    expect(check).toHaveBeenCalledWith(WAKE.checkTimeoutMs)
    expect(await isSettled(ready)).toBe(false)

    await vi.advanceTimersByTimeAsync(100)
    expect(await isSettled(ready)).toBe(true)
  })

  it('checks once for all the requests made while it waits', async () => {
    const wake = serverWake()

    const first = wake.ready()
    const second = wake.ready()
    await vi.advanceTimersByTimeAsync(100)
    await Promise.all([first, second])

    expect(check).toHaveBeenCalledTimes(1)
    // ...and once it answered, the next request goes straight out
    await wake.ready()
    expect(check).toHaveBeenCalledTimes(1)
  })

  it('keeps checking while the server does not answer, then lets requests go', async () => {
    check.mockImplementationOnce(noAnswer).mockImplementationOnce(noAnswer)
    const wake = serverWake()

    const ready = wake.ready()
    await vi.advanceTimersByTimeAsync(WAKE.retryDelayMs) // after the first silence
    expect(check).toHaveBeenCalledTimes(2)
    expect(await isSettled(ready)).toBe(false)

    await vi.advanceTimersByTimeAsync(WAKE.retryDelayMs + 100) // the third check is answered
    expect(check).toHaveBeenCalledTimes(3)
    expect(await isSettled(ready)).toBe(true)
  })

  it('says it is waiting only once the wait is noticeable, and when it is over', async () => {
    check.mockImplementation(answersAfter(WAKE.noticeAfterMs + 5_000))
    const wake = serverWake()

    const ready = wake.ready()
    await vi.advanceTimersByTimeAsync(WAKE.noticeAfterMs - 1)
    expect(onWaitingChange).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(onWaitingChange.mock.calls).toEqual([[true]])

    await vi.advanceTimersByTimeAsync(5_000)
    await ready
    expect(onWaitingChange.mock.calls).toEqual([[true], [false]])
  })

  it('says nothing when the server answers quickly', async () => {
    const wake = serverWake()

    const ready = wake.ready()
    await vi.advanceTimersByTimeAsync(WAKE.noticeAfterMs * 2)
    await ready

    expect(onWaitingChange).not.toHaveBeenCalled()
  })

  it('gives up after a while and lets requests go, to fail as they would have', async () => {
    check.mockImplementation(noAnswer)
    const wake = serverWake()

    const ready = wake.ready()
    await vi.advanceTimersByTimeAsync(WAKE.giveUpAfterMs - WAKE.retryDelayMs)
    expect(await isSettled(ready)).toBe(false)

    await vi.advanceTimersByTimeAsync(WAKE.retryDelayMs)
    expect(await isSettled(ready)).toBe(true)
    expect(onWaitingChange.mock.calls).toEqual([[true], [false]])

    // Retries right after that fail straight away instead of waiting all over again...
    check.mockClear()
    await wake.ready()
    expect(check).not.toHaveBeenCalled()

    // ...and a while later the server is waited for again
    await vi.advanceTimersByTimeAsync(WAKE.failFastAfterGivingUpMs)
    wake.ready()
    expect(check).toHaveBeenCalledTimes(1)
  })

  it('checks again after a quiet spell', async () => {
    const wake = serverWake()
    wake.heard()

    await vi.advanceTimersByTimeAsync(WAKE.quietMs)
    const ready = wake.ready()

    expect(check).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(100)
    await ready
  })

  it('stops holding a request that was cancelled, while the others keep waiting', async () => {
    check.mockImplementation(answersAfter(60_000))
    const wake = serverWake()
    const controller = new AbortController()

    const cancelled = wake.ready(controller.signal)
    const other = wake.ready()
    controller.abort()

    expect(await isSettled(cancelled)).toBe(true)
    expect(await isSettled(other)).toBe(false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await isSettled(other)).toBe(true)
  })

  describe('remembering beyond this page', () => {
    /** Storage shared by "page loads": what one instance saves, the next one loads. */
    function sharedMemory(savedAt = null) {
      let value = savedAt
      return {
        load: vi.fn(() => value),
        save: vi.fn((ms) => (value = ms)),
      }
    }

    it('needs no check after a reload, when the server answered a moment ago', async () => {
      const memory = sharedMemory()
      createServerWake({ check, onWaitingChange, memory }).heard() // the page before the reload

      const reloaded = createServerWake({ check, onWaitingChange, memory })
      await reloaded.ready()

      expect(check).not.toHaveBeenCalled()
    })

    it('needs no check when another tab heard from the server lately', async () => {
      const memory = sharedMemory(Date.now() - 60_000)

      await createServerWake({ check, onWaitingChange, memory }).ready()

      expect(check).not.toHaveBeenCalled()
    })

    it('checks when the last answer anyone got is older than the quiet period', async () => {
      const memory = sharedMemory(Date.now() - WAKE.quietMs - 1_000)

      createServerWake({ check, onWaitingChange, memory }).ready()

      expect(check).toHaveBeenCalledTimes(1)
    })

    it('writes the time down now and then, not on every answer', async () => {
      const memory = sharedMemory()
      const wake = createServerWake({ check, onWaitingChange, memory })

      wake.heard()
      wake.heard()
      await vi.advanceTimersByTimeAsync(1_000)
      wake.heard()
      expect(memory.save).toHaveBeenCalledTimes(1)

      await vi.advanceTimersByTimeAsync(5_000)
      wake.heard()
      expect(memory.save).toHaveBeenCalledTimes(2)
    })
  })

  it('does not hold requests while the browser knows it is offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const wake = serverWake()

    await wake.ready()

    expect(check).not.toHaveBeenCalled()
  })
})
