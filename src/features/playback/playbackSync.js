import { PLAYER_STATUS } from '@/services/video/playerState'

/*
 * Keeps one player in step with the room.
 *
 * The server is the single source of truth (see PlaybackService.java and API.md, section 4): it
 * holds { playing, positionMs, playbackRate, updatedAt, version } and broadcasts the complete
 * state after every change. Where the video should be right now is
 *
 *   positionMs + (playing ? (serverNow - updatedAt) * playbackRate : 0)
 *
 * This module does three things:
 *
 * 1. Follows the room. Whenever the room's state, the player or the clock changes, and once a
 *    second, it compares the player with where the room is and corrects it: play or pause, seek
 *    when it is far off, and for small differences play very slightly faster or slower until
 *    they are gone (smoother than a seek, which makes the video stall). On a slow connection a
 *    seek leaves the player behind again by as long as it took to load, so seeks are spaced
 *    out, are not repeated while the player is still loading, and aim that much ahead.
 *
 * 2. Sends what the viewer does. Play, pause and seek are applied to the player at once and
 *    sent to the server as a PlaybackCommand. Until the server's answer is back, the viewer's
 *    own action is what the player follows, so it never jumps back to the older room state.
 *
 * 3. Tells the two apart. Changes this module makes to the player must not be sent out as new
 *    commands, or two browsers would answer each other forever. The viewer's actions arrive
 *    through play(), pause() and seek(), so nothing has to be guessed from the player's events,
 *    with one exception: a player that starts or stops on its own (a click inside YouTube's
 *    player, a media key). That is taken as the viewer's action only when this module has not
 *    touched the player for a moment; otherwise, and for viewers who may not control playback,
 *    the player is put back to where the room is.
 *
 * It knows nothing about React, the WebSocket or the kind of player: everything comes in
 * through the options, which is also what makes it testable.
 */

export const playbackDestination = (code) => `/app/rooms/${code}/playback`

export const SYNC = {
  /** How often the player is compared with the room. */
  tickMs: 1_000,
  /** Paused: everyone should be on the same picture (this is about one frame). */
  pausedToleranceS: 0.04,
  /** While playing: seek when further off than this; less is closed by adjusting the speed. */
  driftSeekS: 0.5,
  /**
   * For players whose speed cannot be adjusted finely (YouTube): seek when further off than
   * this just after someone played, paused or seeked...
   */
  newStateToleranceS: 0.25,
  /** ...and than this the rest of the time. */
  coarseDriftSeekS: 1,
  /** A seek makes the player buffer, which puts it behind again: wait before seeking once more... */
  driftSeekCooldownMs: 3_000,
  /** ...unless the player has this much loaded beyond where it must go: that seek costs nothing. */
  loadedMarginS: 0.5,
  loadedSeekIntervalMs: 1_000,
  /** A seek to something not loaded aims ahead by as long as the last such seek took, at most this. */
  maxSeekLeadS: 3,
  /** Differences smaller than this are left alone. */
  nudgeDeadbandS: 0.05,
  /** Speed change per second of difference, and its limit (10%: not noticeable). */
  nudgeGain: 0.3,
  nudgeMax: 0.1,
  /** Closer to the end than this counts as the end... */
  endMarginS: 0.25,
  /** ...and this, for a player that has already finished. */
  endedMarginS: 1,
  /** After this module touches the player, its events are not taken as the viewer's for this long. */
  quietMs: 1_000,
  /** How long the viewer's own action stands in for the room's state while unanswered. */
  localIntentMs: 3_000,
  /**
   * Commands are at least this far apart (dragging the seek bar would otherwise send dozens a
   * second); and only one is on its way at a time, see send().
   */
  seekSendIntervalMs: 150,
  /** A player that has not started this long after being asked to was stopped by the browser. */
  blockedCheckMs: 2_000,
}

const isActive = (status) => status === PLAYER_STATUS.playing || status === PLAYER_STATUS.buffering
const isReady = (status) =>
  Boolean(status) && status !== PLAYER_STATUS.loading && status !== PLAYER_STATUS.error
const toMs = (seconds) => Math.max(Math.round(seconds * 1000), 0)
const clamp = (value, min, max) => Math.min(Math.max(value, min), max)

/**
 * @param player           { play() -> Promise<boolean | null>, pause(), seek(s), setPlaybackRate(r), getCurrentTime() }
 *                         (play: false when the browser refused to start, null when interrupted)
 * @param userId           this viewer; states the server marks as changed by them answer their commands
 * @param canNudgeRate     whether the player accepts any speed (a <video> does, YouTube does not)
 * @param getServerNow     () => server time in ms, or null while the clock offset is unknown
 * @param sendCommand      (PlaybackCommand) => boolean; false when it could not be sent
 * @param onBlockedChange  called with true when the browser refuses to start playback until the
 *                         viewer clicks, and with false when that is over
 */
export function createPlaybackSync({
  player,
  userId,
  canNudgeRate,
  getServerNow,
  sendCommand,
  onBlockedChange,
}) {
  let room = null // the latest PlaybackState from the server
  let playerState = null
  let canControl = false
  // The viewer's own latest action, followed until the server has answered it:
  // { playing, positionMs, at, expires } in this device's time
  let local = null
  // One command on its way at a time: the next one waits for its answer, so commands from this
  // viewer can never overtake each other, and each is made from the newest state the room is at
  let inFlight = false
  let queued = false // the viewer acted again meanwhile: their latest action goes next
  let lastSentAt = -Infinity
  let sendTimer = null
  let quietUntil = 0
  let lastSeek = null // { target }: where the player was last sent for the current state
  let lastSeekAt = 0
  let timedSeekAt = null // when a seek started whose duration is being measured
  let seekLeadS = 0 // how long a seek to something not loaded takes on this connection
  let rateSet = null
  let blocked = false
  let awaitingStart = false
  let blockedTimer = null
  let destroyed = false

  const roomRate = () => room?.playbackRate || 1

  function setBlocked(value) {
    if (blocked !== value) {
      blocked = value
      onBlockedChange?.(value)
    }
  }

  function clearLocal() {
    local = null
    inFlight = false
    queued = false
    clearTimeout(sendTimer)
    sendTimer = null
  }

  /** Where the player should be right now: { playing, position (s), rate }, or null if unknown. */
  function desired() {
    if (local && Date.now() > local.expires) {
      clearLocal() // never answered (lost, or refused): back to the room's state
    }
    if (local) {
      const elapsedS = local.playing ? ((Date.now() - local.at) / 1000) * roomRate() : 0
      return {
        playing: local.playing,
        position: local.positionMs / 1000 + elapsedS,
        rate: roomRate(),
      }
    }
    if (!room?.source) {
      return null
    }
    if (!room.playing) {
      return { playing: false, position: room.positionMs / 1000, rate: roomRate() }
    }
    const serverNow = getServerNow()
    if (serverNow === null) {
      return null // cannot tell how long it has been playing until the clock offset is known
    }
    const elapsedS = Math.max(serverNow - room.updatedAt, 0) / 1000
    return {
      playing: true,
      position: room.positionMs / 1000 + elapsedS * roomRate(),
      rate: roomRate(),
    }
  }

  const quiet = () => {
    quietUntil = Date.now() + SYNC.quietMs
  }

  /** `timed`: measure how long the player takes to play again, to aim the next such seek ahead. */
  function seekPlayer(target, { timed = false } = {}) {
    quiet()
    lastSeek = { target }
    lastSeekAt = Date.now()
    timedSeekAt = timed ? lastSeekAt : null
    player.seek(target)
  }

  function startPlayer() {
    if (awaitingStart) {
      return
    }
    awaitingStart = true
    quiet()
    Promise.resolve(player.play()).then((allowed) => {
      if (destroyed) {
        return
      }
      if (allowed === null) {
        awaitingStart = false // interrupted, not refused: the next check starts it again if needed
        return
      }
      if (!allowed) {
        awaitingStart = false
        setBlocked(true)
        return
      }
      // Not every player can tell whether the browser let it start (YouTube cannot): check
      clearTimeout(blockedTimer)
      blockedTimer = setTimeout(() => {
        awaitingStart = false
        if (desired()?.playing && isReady(playerState?.status) && !isActive(playerState.status)) {
          setBlocked(playerState.status !== PLAYER_STATUS.ended)
        }
      }, SYNC.blockedCheckMs)
    })
  }

  /**
   * Compares the player with where it should be and corrects it.
   * `fresh`: something just changed (a new state, the player became ready), so act at once
   * and precisely; otherwise this is the routine check.
   */
  function reconcile({ fresh = false } = {}) {
    if (destroyed || !isReady(playerState?.status)) {
      return
    }
    const want = desired()
    if (!want) {
      return
    }
    const { status, duration } = playerState
    const active = isActive(status)
    // A live stream has no position to agree on: only play and pause are shared
    const seekable = Number.isFinite(duration) && duration > 0
    // A player that has reached the end is not sent back for a last fraction of a second
    const endMargin = status === PLAYER_STATUS.ended ? SYNC.endedMarginS : SYNC.endMarginS
    const overEnd = seekable && want.position >= duration - endMargin
    const target = overEnd ? duration : Math.max(want.position, 0)
    let nudge = 0

    if (seekable) {
      const difference = target - player.getCurrentTime() // positive: the player is behind
      const distance = Math.abs(difference)
      const alreadySeeked = lastSeek?.target === target

      if (overEnd || !want.playing) {
        const tolerance = overEnd ? SYNC.endMarginS * 2 : SYNC.pausedToleranceS
        // Once per target: a player that cannot land exactly on it (YouTube seeks to a nearby
        // key frame) must not be asked again and again
        if (
          distance > tolerance &&
          !alreadySeeked &&
          !(overEnd && status === PLAYER_STATUS.ended)
        ) {
          seekPlayer(target)
        }
      } else if (status === PLAYER_STATUS.ended) {
        // Back from the end. Playing comes once the player has left the end: asking a <video>
        // to play while it is still there restarts it from the beginning.
        if (!alreadySeeked) {
          seekPlayer(target)
        }
        return
      } else {
        // A player whose speed can be adjusted closes anything up to driftSeekS smoothly.
        // One that cannot is put right precisely when the room changes, and left alone after
        const threshold = canNudgeRate
          ? SYNC.driftSeekS
          : fresh
            ? SYNC.newStateToleranceS
            : SYNC.coarseDriftSeekS
        const sinceLastSeekMs = Date.now() - lastSeekAt
        // What the player needs is already loaded (a <video> knows; YouTube's figure is too
        // rough to rely on): the seek is immediate, so there is no reason to wait with it
        const loaded =
          canNudgeRate &&
          difference > 0 &&
          playerState.buffered - target > SYNC.loadedMarginS &&
          sinceLastSeekMs >= SYNC.loadedSeekIntervalMs
        // Otherwise a seek makes the player load, and leaves it behind by as long as that
        // takes. So: not again while it is still loading from the last one, not too often,
        // and aimed ahead by as long as the last one took.
        const worthIt =
          fresh ||
          loaded ||
          (status !== PLAYER_STATUS.buffering && sinceLastSeekMs >= SYNC.driftSeekCooldownMs)
        // A player the browser will not start is brought to the right place when it does start
        const waitingForViewer = blocked && !active
        if (distance > threshold && worthIt && !waitingForViewer) {
          const catchingUp = active && difference > 0 && !loaded
          const lead = catchingUp ? Math.min(seekLeadS, duration - endMargin - target) : 0
          seekPlayer(target + Math.max(lead, 0), { timed: catchingUp })
        } else if (
          canNudgeRate &&
          status === PLAYER_STATUS.playing &&
          distance > SYNC.nudgeDeadbandS
        ) {
          nudge = clamp(difference * SYNC.nudgeGain, -SYNC.nudgeMax, SYNC.nudgeMax)
        }
      }
    }

    const rate = Math.round(want.rate * (1 + nudge) * 100) / 100
    if (Math.abs((rateSet ?? playerState.playbackRate) - rate) > 0.001) {
      rateSet = rate
      player.setPlaybackRate(rate)
    }

    if (overEnd) {
      // The video is over for the room. A player still running gets there by itself.
      setBlocked(false)
    } else if (want.playing && !active) {
      if (!blocked) {
        startPlayer()
      }
    } else if (!want.playing) {
      setBlocked(false)
      if (active) {
        quiet()
        player.pause()
      }
    }
  }

  // Sends the viewer's latest action (`local`), made from the state the room is at now. One that
  // waited (`deferred`) is moved on to now if it plays; one sent at once is exactly what they did
  function transmit(deferred = false) {
    sendTimer = null
    if (destroyed || !local) {
      inFlight = false
      return false
    }
    const elapsedMs = deferred && local.playing ? (Date.now() - local.at) * roomRate() : 0
    const sent = Boolean(
      sendCommand({
        playing: local.playing,
        positionMs: toMs((local.positionMs + elapsedMs) / 1000),
        version: room?.version,
      }),
    )
    inFlight = sent
    if (sent) {
      lastSentAt = Date.now()
    }
    return sent
  }

  /**
   * Sends the viewer's action (`local`): now, or, while an earlier one is on its way, once that is
   * answered (only the latest action then goes). False if it could not be sent (not connected).
   */
  function send(deferred = false) {
    if (inFlight) {
      queued = true
      return true
    }
    inFlight = true
    const waitMs = lastSentAt + SYNC.seekSendIntervalMs - Date.now()
    if (waitMs > 0) {
      sendTimer = setTimeout(() => transmit(true), waitMs)
      return true
    }
    return transmit(deferred)
  }

  /** The room answered the command on its way. True if the viewer's next action was sent. */
  function answered() {
    inFlight = false
    if (queued && local) {
      queued = false
      return send(true) // it waited for this answer
    }
    queued = false
    return false
  }

  /** The viewer's action becomes what the player follows, and is sent to the room. */
  function act(intent) {
    const before = local
    local = { ...intent, at: Date.now(), expires: Date.now() + SYNC.localIntentMs }
    if (!send()) {
      local = before
      return false // not connected: nothing changes, here or for anyone else
    }
    return true
  }

  const tick = setInterval(() => reconcile(), SYNC.tickMs)

  // Timers are slowed down in a background tab: catch up the moment the viewer is back
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      reconcile({ fresh: true })
    }
  }
  document.addEventListener('visibilitychange', onVisibilityChange)

  return {
    /** A playback state from the server (the cached room's `playback`). */
    setRoomState(next) {
      if (room && next.version < room.version) {
        return // older than what is already known
      }
      const isNew = !room || next.version > room.version
      room = next
      if (!isNew) {
        return
      }
      if (local) {
        if (inFlight && next.updatedBy === userId && answered()) {
          return // the viewer's next action is on its way: keep following it
        }
        if (inFlight || queued) {
          return // someone else's change, while the viewer's is on its way: its answer decides
        }
        clearLocal()
      }
      lastSeek = null
      reconcile({ fresh: true })
    },

    /** The player's state, every time it changes. */
    setPlayerState(next) {
      const previous = playerState
      playerState = next
      if (destroyed) {
        return
      }
      const active = isActive(next.status)
      if (timedSeekAt !== null && next.status !== PLAYER_STATUS.buffering) {
        if (next.status === PLAYER_STATUS.playing) {
          seekLeadS = Math.min((Date.now() - timedSeekAt) / 1000, SYNC.maxSeekLeadS)
        }
        timedSeekAt = null
      }
      if (active) {
        awaitingStart = false
        clearTimeout(blockedTimer)
        setBlocked(false)
      }
      if (previous && previous.status === next.status && previous.duration === next.duration) {
        return // only the position moved on
      }
      const becameReady = !isReady(previous?.status) && isReady(next.status)
      const wasActive = isActive(previous?.status)
      const want = desired()
      // The player started or stopped without this module asking it to
      const onItsOwn =
        want &&
        !becameReady &&
        Date.now() >= quietUntil &&
        document.visibilityState === 'visible' &&
        ((active && !wasActive && !want.playing) ||
          (next.status === PLAYER_STATUS.paused && wasActive && want.playing))

      if (
        onItsOwn &&
        canControl &&
        act({ playing: active, positionMs: toMs(player.getCurrentTime()) })
      ) {
        return // the viewer's action: now the room's
      }
      reconcile({ fresh: becameReady })
    },

    setCanControl(value) {
      canControl = value
    },

    /** The clock offset became known, or the connection is back: look again at once. */
    refresh() {
      reconcile({ fresh: true })
    },

    /** The server refused the viewer's command: back to the room's state. */
    rejected() {
      clearLocal()
      lastSeek = null
      reconcile({ fresh: true })
    },

    // ---- the viewer's actions, from the app's own controls ----

    play() {
      if (!canControl || !isReady(playerState?.status)) {
        return
      }
      const fromStart = playerState.status === PLAYER_STATUS.ended
      const positionMs = fromStart ? 0 : toMs(player.getCurrentTime())
      if (!act({ playing: true, positionMs })) {
        return
      }
      if (fromStart) {
        seekPlayer(0)
      }
      setBlocked(false)
      awaitingStart = false
      startPlayer() // inside the click, which is what lets the browser start playback
    },

    pause() {
      if (!canControl || !isReady(playerState?.status)) {
        return
      }
      if (act({ playing: false, positionMs: toMs(player.getCurrentTime()) })) {
        quiet()
        player.pause()
      }
    },

    seek(seconds) {
      if (!canControl || !isReady(playerState?.status)) {
        return
      }
      const { duration } = playerState
      const target = clamp(
        seconds,
        0,
        Number.isFinite(duration) && duration > 0 ? duration : seconds,
      )
      // A seek keeps playing or paused as it is
      const playing = desired()?.playing ?? room?.playing ?? false
      if (!act({ playing, positionMs: toMs(target) })) {
        return
      }
      seekPlayer(target)
    },

    /** The viewer clicked "join" after the browser refused to start playback on its own. */
    resume() {
      setBlocked(false)
      awaitingStart = false
      reconcile({ fresh: true })
    },

    destroy() {
      destroyed = true
      clearInterval(tick)
      clearTimeout(blockedTimer)
      clearTimeout(sendTimer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    },
  }
}
