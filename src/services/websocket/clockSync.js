/*
 * Works out how far this device's clock is from the server's, so server timestamps (when
 * playback started, where it was at that moment) can be turned into "where should the video be
 * right now" on this device.
 *
 * The backend's contract (see TimeSync.java): send { clientTime } to /app/rooms/{code}/time and
 * the reply { clientTime, serverTime } arrives on /user/queue/time. Then
 *
 *   roundTrip = now - clientTime
 *   offset    = serverTime - (clientTime + roundTrip / 2)      // serverNow = Date.now() + offset
 *
 * The estimate is off by at most half the round trip, so of several samples the one with the
 * shortest round trip is the best.
 */

export const TIME_REPLIES = '/user/queue/time'
export const timeDestination = (code) => `/app/rooms/${code}/time`

const SAMPLES = 5
const SAMPLE_INTERVAL_MS = 300
const RESYNC_INTERVAL_MS = 60_000 // clocks drift, and a later sample may have a shorter round trip

/**
 * @param socket    a room socket (services/websocket/roomSocket)
 * @param onOffset  called with the offset in milliseconds whenever the estimate improves
 * @returns { sync(), stop() }: call `sync()` after every (re)connection
 */
export function createClockSync({ socket, code, onOffset }) {
  let best = null // { offset, roundTrip } of the current round of samples
  let published = null
  let remaining = 0
  let sampleTimer = null
  let resyncTimer = null

  const stopListening = socket.subscribe(TIME_REPLIES, ({ clientTime, serverTime }) => {
    const now = Date.now()
    const roundTrip = now - clientTime
    if (typeof serverTime !== 'number' || roundTrip < 0) {
      return // a reply to something else, or this device's clock was changed in between
    }
    if (!best || roundTrip < best.roundTrip) {
      best = { offset: Math.round(serverTime - (clientTime + roundTrip / 2)), roundTrip }
      if (best.offset !== published) {
        published = best.offset
        onOffset(best.offset)
      }
    }
  })

  function sample() {
    remaining -= 1
    // Not sent while disconnected; sync() is called again when the connection is back
    socket.send(timeDestination(code), { clientTime: Date.now() })
    if (remaining > 0) {
      sampleTimer = setTimeout(sample, SAMPLE_INTERVAL_MS)
    }
  }

  function sync() {
    clearTimeout(sampleTimer)
    clearTimeout(resyncTimer)
    best = null // a new round: the best sample of this round replaces the previous estimate
    remaining = SAMPLES
    sample()
    resyncTimer = setTimeout(sync, RESYNC_INTERVAL_MS)
  }

  return {
    sync,
    stop() {
      clearTimeout(sampleTimer)
      clearTimeout(resyncTimer)
      stopListening()
    },
  }
}
