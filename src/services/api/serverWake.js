/*
 * Waiting for a backend that may be asleep.
 *
 * Some hosts stop a backend nobody has used for a while (Render's free plan does after 15
 * minutes) and start it again on the next request. Starting takes a minute or more: longer than
 * the API client waits for an answer, so the first visitor after a quiet spell was told that the
 * server could not be reached.
 *
 * So when the server has not been heard from for a while, requests are held until a health check
 * gets an answer, and only then sent. The health check is the only request that is repeated while
 * waiting: a sign-in or a new room is never sent twice.
 */

export const WAKE = {
  /** Heard from the server within this long: it is awake (hosts wait 15 minutes before sleeping). */
  quietMs: 10 * 60_000,
  /** How long one health check may take. */
  checkTimeoutMs: 30_000,
  /** The pause after a health check that got no answer. */
  retryDelayMs: 2_000,
  /** Stop waiting after this long, and let requests fail as they would have. */
  giveUpAfterMs: 3 * 60_000,
  /** After giving up, let requests fail straight away for this long (retries do not wait again). */
  failFastAfterGivingUpMs: 60_000,
  /** Tell the person only when the wait is noticeable. */
  noticeAfterMs: 1_500,
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Resolves when `promise` settles, or as soon as `signal` aborts (the request then cancels itself). */
function untilSettledOrAborted(promise, signal) {
  if (!signal) {
    return promise
  }
  if (signal.aborted) {
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    signal.addEventListener('abort', resolve, { once: true })
    promise.then(resolve, resolve).finally(() => signal.removeEventListener('abort', resolve))
  })
}

/**
 * `check(timeoutMs)` asks the server whether it is there: it resolves when the server answered
 * at all (an error status counts, the server is running), and rejects when nothing answered.
 * `onWaitingChange(true | false)` is told when a noticeable wait starts and ends.
 */
export function createServerWake({
  check,
  onWaitingChange = () => {},
  now = () => Date.now(),
  timing = WAKE,
}) {
  let lastHeardAt = -Infinity
  let gaveUpAt = -Infinity
  let waiting = null

  /** The server answered something: it is awake. */
  function heard() {
    lastHeardAt = now()
  }

  async function waitUntilAwake() {
    const startedAt = now()
    let told = false
    const notice = setTimeout(() => {
      told = true
      onWaitingChange(true)
    }, timing.noticeAfterMs)

    try {
      while (now() - startedAt < timing.giveUpAfterMs) {
        try {
          await check(timing.checkTimeoutMs)
          heard()
          return
        } catch {
          await delay(timing.retryDelayMs)
        }
      }
      gaveUpAt = now()
    } finally {
      clearTimeout(notice)
      if (told) {
        onWaitingChange(false)
      }
      waiting = null
    }
  }

  /**
   * Resolves when a request may be sent: at once when the server was heard from lately, when a
   * wait just gave up, or when the browser knows it is offline (waiting would not help: the
   * request fails straight away). Requests made while a wait is on share it. An aborted `signal`
   * stops this request waiting.
   */
  function ready(signal) {
    const recentlyHeard = now() - lastHeardAt < timing.quietMs
    const justGaveUp = now() - gaveUpAt < timing.failFastAfterGivingUpMs
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false
    if (recentlyHeard || justGaveUp || offline) {
      return Promise.resolve()
    }
    waiting ??= waitUntilAwake()
    return untilSettledOrAborted(waiting, signal)
  }

  return { ready, heard }
}
