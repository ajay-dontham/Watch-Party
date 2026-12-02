/*
 * The contract every player implementation follows, so the rest of the app can treat a file,
 * a stream and a YouTube video the same way.
 *
 *   createXPlayer(mount, source, onChange) -> controller
 *
 *   mount     an empty element the player may fill (with a <video>, or YouTube's iframe)
 *   source    from resolveSource()
 *   onChange  called with a new state object whenever anything about the playback changes
 *
 * State:
 *   status        a PLAYER_STATUS value
 *   currentTime   seconds
 *   duration      seconds; 0 while unknown, Infinity for a live stream
 *   buffered      seconds loaded ahead from the start (for the seek bar)
 *   volume        0 to 1
 *   muted         boolean
 *   playbackRate  1 is normal speed
 *   error         null, or a message that can be shown to the viewer
 *
 * Controller:
 *   play()                 -> Promise<boolean>; false when the browser refused (autoplay rules)
 *   pause()
 *   seek(seconds)
 *   setVolume(0..1)        also unmutes when above 0
 *   setMuted(boolean)
 *   setPlaybackRate(rate)
 *   getCurrentTime()       seconds, read at this instant
 *   destroy()              stops everything and empties `mount`
 */

export const PLAYER_STATUS = {
  /** Nothing can be shown yet. */
  loading: 'loading',
  paused: 'paused',
  playing: 'playing',
  /** Meant to be playing, but waiting for data. */
  buffering: 'buffering',
  ended: 'ended',
  /** Cannot play; `error` says why. */
  error: 'error',
}

export const INITIAL_PLAYER_STATE = Object.freeze({
  status: PLAYER_STATUS.loading,
  currentTime: 0,
  duration: 0,
  buffered: 0,
  volume: 1,
  muted: false,
  playbackRate: 1,
  error: null,
})
