import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { INITIAL_PLAYER_STATE } from '@/services/video/playerState'
import { createPlaybackSync, playbackDestination } from './playbackSync'

/*
 * The sync engine, with a simulated player and simulated time. The player behaves like a real
 * one: it keeps time while playing (at the speed it was given), and reports its changes.
 */

const ME = 'user-me'
const SOMEONE = 'user-someone'
const SOURCE = { type: 'DIRECT_URL', url: 'https://example.com/film.mp4' }
const STEP_MS = 50

let sync
let player
let sent
let blockedChanges
let connected
let clockOffset // ms the server's clock is ahead of this device's; null = not measured yet
let version

const serverNow = () => Date.now() + clockOffset

function setup({ canControl = true, canNudgeRate = true, duration = 600 } = {}) {
  player = {
    status: 'loading',
    time: 0,
    rate: 1,
    duration,
    loadedUntil: 0, // how far the video is loaded, in seconds
    seekTakesMs: 0, // how long the player loads after a seek while playing
    stalledUntil: null,
    allowsPlay: true, // false: the browser refuses to start playback
    interrupted: false, // true: play() is cut short (by a pause or a new source), not refused
    startsWhenAsked: true, // false: accepts play() but never starts (a blocked YouTube player)
    play: vi.fn(async () => {
      if (player.interrupted) {
        return null
      }
      if (player.allowsPlay && player.startsWhenAsked) {
        player.report('playing')
      }
      return player.allowsPlay
    }),
    pause: vi.fn(() => player.report('paused')),
    seek: vi.fn((seconds) => {
      const wasLoaded = seconds <= player.loadedUntil
      player.time = seconds
      if (player.status === 'ended' && seconds < player.duration) {
        player.report('paused') // a <video> that leaves the end is paused there
      } else if (isRunning() && player.seekTakesMs > 0 && !wasLoaded) {
        player.stalledUntil = Date.now() + player.seekTakesMs
        player.report('buffering')
      }
    }),
    setPlaybackRate: vi.fn((rate) => {
      player.rate = rate
    }),
    getCurrentTime: () => player.time,
    /** The player's status changes, and it says so. */
    report(status) {
      player.status = status
      sync.setPlayerState({
        ...INITIAL_PLAYER_STATE,
        status,
        duration: player.duration,
        currentTime: player.time,
        buffered: player.loadedUntil,
        playbackRate: player.rate,
      })
    },
  }
  const isRunning = () => player.status === 'playing' || player.status === 'buffering'
  sync = createPlaybackSync({
    player,
    userId: ME,
    canNudgeRate,
    getServerNow: () => (clockOffset === null ? null : serverNow()),
    sendCommand: (command) => {
      if (connected) {
        sent.push(command)
      }
      return connected
    },
    onBlockedChange: (blocked) => blockedChanges.push(blocked),
  })
  sync.setCanControl(canControl)
}

/** Time passes; a playing player moves on, and stops at the end. */
async function advance(ms) {
  for (let elapsed = 0; elapsed < ms; elapsed += STEP_MS) {
    if (player.status === 'buffering' && player.stalledUntil && Date.now() >= player.stalledUntil) {
      player.stalledUntil = null
      player.report('playing') // loaded: it plays on from where it was sent
    }
    if (player.status === 'playing') {
      player.time = Math.min(player.time + (STEP_MS / 1000) * player.rate, player.duration)
      if (player.time >= player.duration) {
        player.report('ended')
      }
    }
    await vi.advanceTimersByTimeAsync(STEP_MS)
  }
}

/** The server announces a playback state. `ago`: how long ago (ms) the change happened. */
function roomIs({ playing, at, ago = 0, by = SOMEONE, rate = 1 }) {
  version += 1
  sync.setRoomState({
    source: SOURCE,
    playing,
    positionMs: at * 1000,
    playbackRate: rate,
    updatedAt: serverNow() - ago,
    updatedBy: by,
    version,
    serverTime: serverNow(),
  })
}

/** The server answers this viewer's latest command the way the real one does. */
function serverAnswers(command = sent.at(-1)) {
  roomIs({ playing: command.playing, at: command.positionMs / 1000, by: ME })
}

/** The room is playing from `at` and the player has followed. */
async function playingTogether({ at = 100, ...options } = {}) {
  setup(options)
  player.report('paused')
  roomIs({ playing: true, at })
  await advance(STEP_MS)
  expect(player.status).toBe('playing')
  player.seek.mockClear()
  player.play.mockClear()
  player.setPlaybackRate.mockClear()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'))
  sent = []
  blockedChanges = []
  connected = true
  clockOffset = 0
  version = 0
})

afterEach(() => {
  sync?.destroy()
  vi.useRealTimers()
})

describe('following the room', () => {
  it('brings a paused room to the same picture, and stays paused', async () => {
    setup()
    player.report('paused')

    roomIs({ playing: false, at: 30 })
    await advance(STEP_MS)

    expect(player.seek).toHaveBeenCalledWith(30)
    expect(player.play).not.toHaveBeenCalled()
  })

  it('joins a room that has been playing for a while at the right place', async () => {
    setup()
    player.report('paused')

    roomIs({ playing: true, at: 20, ago: 10_000 }) // started at 0:20, ten seconds ago
    await advance(STEP_MS)

    expect(player.seek).toHaveBeenCalledWith(30)
    expect(player.play).toHaveBeenCalledTimes(1)
    expect(player.status).toBe('playing')
  })

  it("measures time on the server's clock, not this device's", async () => {
    clockOffset = -90_000 // this device's clock is a minute and a half fast
    setup()
    player.report('paused')

    roomIs({ playing: true, at: 20, ago: 10_000 })
    await advance(STEP_MS)

    expect(player.seek).toHaveBeenCalledWith(30)
  })

  it('accounts for the playback speed of the room', async () => {
    setup()
    player.report('paused')

    roomIs({ playing: true, at: 20, ago: 10_000, rate: 1.5 })
    await advance(STEP_MS)

    expect(player.seek).toHaveBeenCalledWith(35)
    expect(player.setPlaybackRate).toHaveBeenLastCalledWith(1.5)
  })

  it('waits for the clock offset before following a playing room', async () => {
    clockOffset = null
    setup()
    player.report('paused')
    sync.setRoomState({
      source: SOURCE,
      playing: true,
      positionMs: 20_000,
      playbackRate: 1,
      updatedAt: Date.now() + 5_000 - 10_000, // on a server clock 5 s ahead
      version: 1,
    })
    await advance(2_000)
    expect(player.play).not.toHaveBeenCalled()

    clockOffset = 5_000
    sync.refresh()
    await advance(STEP_MS)

    expect(player.seek).toHaveBeenCalledWith(32)
    expect(player.play).toHaveBeenCalled()
  })

  it('needs no clock for a paused room', async () => {
    clockOffset = null
    setup()
    player.report('paused')

    sync.setRoomState({ source: SOURCE, playing: false, positionMs: 45_000, version: 1 })

    expect(player.seek).toHaveBeenCalledWith(45)
  })

  it('waits until the player has loaded the video', async () => {
    setup()
    roomIs({ playing: true, at: 20 })
    await advance(1_000)
    expect(player.play).not.toHaveBeenCalled()

    player.report('paused') // loaded
    await advance(STEP_MS)

    expect(player.seek).toHaveBeenCalledWith(21)
    expect(player.play).toHaveBeenCalledTimes(1)
  })

  it('pauses with the room, on the same picture', async () => {
    await playingTogether({ at: 100 })
    await advance(5_000)

    roomIs({ playing: false, at: 104.6 }) // paused by someone a little behind us

    expect(player.pause).toHaveBeenCalledTimes(1)
    expect(player.seek).toHaveBeenCalledWith(104.6)
  })

  it('jumps with the room when someone seeks', async () => {
    await playingTogether({ at: 100 })

    roomIs({ playing: true, at: 400 })
    await advance(STEP_MS)

    expect(player.seek).toHaveBeenCalledWith(400)
    expect(player.status).toBe('playing')
  })

  it('does nothing when the same state arrives again', async () => {
    await playingTogether({ at: 100 })
    await advance(3_000)
    player.pause.mockClear()

    sync.setRoomState({
      source: SOURCE,
      playing: true,
      positionMs: 100_000,
      playbackRate: 1,
      updatedAt: serverNow() - 3_050,
      updatedBy: SOMEONE,
      version, // unchanged
    })

    expect(player.seek).not.toHaveBeenCalled()
    expect(sent).toEqual([])
  })

  it('never sends anything just because it follows the room', async () => {
    setup()
    player.report('paused')
    roomIs({ playing: true, at: 20, ago: 10_000 })
    await advance(3_000)
    roomIs({ playing: false, at: 33 })
    await advance(3_000)
    roomIs({ playing: true, at: 200 })
    await advance(3_000)

    expect(sent).toEqual([])
  })
})

describe('staying together while playing', () => {
  const expectedAt = (startedAt, startedMsAgo) => startedAt + startedMsAgo / 1000

  it('leaves a player alone that is where it should be', async () => {
    await playingTogether({ at: 100 })

    await advance(10_000)

    expect(player.seek).not.toHaveBeenCalled()
    expect(player.setPlaybackRate).not.toHaveBeenCalled()
  })

  it('catches up a player that fell a little behind by playing slightly faster, without a seek', async () => {
    await playingTogether({ at: 100 })
    await advance(2_000)
    player.time -= 0.3 // stalled for a moment

    await advance(1_000)
    expect(player.rate).toBeGreaterThan(1)
    expect(player.rate).toBeLessThanOrEqual(1.1)

    await advance(15_000)
    expect(Math.abs(player.time - expectedAt(100, 18_050))).toBeLessThan(0.06)
    expect(player.rate).toBe(1)
    expect(player.seek).not.toHaveBeenCalled()
  })

  it('slows down a player that got ahead', async () => {
    await playingTogether({ at: 100 })
    player.time += 0.3

    await advance(1_000)
    expect(player.rate).toBeLessThan(1)
    expect(player.rate).toBeGreaterThanOrEqual(0.9)

    await advance(15_000)
    expect(Math.abs(player.time - expectedAt(100, 16_050))).toBeLessThan(0.06)
    expect(player.rate).toBe(1)
  })

  it('seeks a player that is far off', async () => {
    await playingTogether({ at: 100 })
    await advance(5_000)
    player.time -= 4 // buffered for four seconds

    await advance(1_000)

    expect(player.seek).toHaveBeenCalledTimes(1)
    expect(player.seek.mock.calls[0][0]).toBeCloseTo(106, 0)
  })

  it('does not seek again and again while the player is still catching its breath', async () => {
    await playingTogether({ at: 100 })
    await advance(5_000)
    player.seek.mockImplementation(() => {}) // a seek that does not get the player there

    player.time -= 4
    await advance(1_000)
    expect(player.seek).toHaveBeenCalledTimes(1)
    await advance(2_000)
    expect(player.seek).toHaveBeenCalledTimes(1) // seeking makes a player buffer: give it time

    await advance(1_500)
    expect(player.seek).toHaveBeenCalledTimes(2)
  })

  describe('on a connection where a seek takes a while to load', () => {
    const behindBy = (startedAt, startedMsAgo) => startedAt + startedMsAgo / 1000 - player.time

    it('does not seek again while the player is still loading from the last seek', async () => {
      await playingTogether({ at: 100 })
      await advance(5_000)
      player.seekTakesMs = 8_000

      player.time -= 4
      await advance(7_000) // one seek; loading all this time, falling further behind

      expect(player.status).toBe('buffering')
      expect(player.seek).toHaveBeenCalledTimes(1)
    })

    it('aims the next seek ahead by as long as the last one took, and arrives on time', async () => {
      await playingTogether({ at: 100 })
      await advance(5_000)
      player.seekTakesMs = 1_500

      player.time -= 4
      await advance(1_000) // seeks to where the room is; loads for 1.5 s; is 1.5 s behind
      await advance(6_000) // seeks again, 1.5 s ahead of the room this time

      expect(player.seek).toHaveBeenCalledTimes(2)
      await advance(4_000)
      expect(Math.abs(behindBy(100, 16_050))).toBeLessThan(0.2)
      expect(player.seek).toHaveBeenCalledTimes(2) // and that was the end of it
    })

    it('catches up at once, without waiting, when what it needs is already loaded', async () => {
      await playingTogether({ at: 100 })
      await advance(5_000)
      player.seekTakesMs = 1_500
      player.time -= 4
      await advance(1_000)
      expect(player.seek).toHaveBeenCalledTimes(1)

      // Loaded and playing again, 1.5 s behind, with the next half minute in its buffer
      await advance(1_000)
      player.loadedUntil = player.time + 30
      player.report('playing')
      await advance(1_000)

      expect(player.seek).toHaveBeenCalledTimes(2)
      expect(player.status).toBe('playing') // no loading this time
      expect(Math.abs(behindBy(100, 8_050))).toBeLessThan(0.2)
    })

    it('does not change the speed of a player that is loading', async () => {
      await playingTogether({ at: 100 })
      await advance(5_000)
      player.seekTakesMs = 8_000
      player.time -= 4
      await advance(1_000)
      player.setPlaybackRate.mockClear()

      await advance(5_000)

      expect(player.setPlaybackRate).not.toHaveBeenCalled()
    })
  })

  it('keeps the speed of the room while correcting', async () => {
    await playingTogether({ at: 100 })
    roomIs({ playing: true, at: 100, rate: 2 })
    await advance(1_000)
    player.time -= 0.3

    await advance(1_000)

    expect(player.rate).toBeGreaterThan(2)
    expect(player.rate).toBeLessThanOrEqual(2.2)
  })

  describe('with a player whose speed cannot be adjusted finely (YouTube)', () => {
    it('tolerates a small difference, and never changes the speed for it', async () => {
      await playingTogether({ at: 100, canNudgeRate: false })
      player.time -= 0.7

      await advance(5_000)

      expect(player.seek).not.toHaveBeenCalled()
      expect(player.setPlaybackRate).not.toHaveBeenCalled()
    })

    it('is put right precisely when someone plays, pauses or seeks', async () => {
      await playingTogether({ at: 100, canNudgeRate: false })
      await advance(5_000)
      player.time -= 0.4 // tolerated while nothing happens...

      roomIs({ playing: true, at: 105.05 }) // ...until the room changes: here, a play at the same place
      await advance(STEP_MS)

      expect(player.seek).toHaveBeenCalledTimes(1)
      expect(player.seek.mock.calls[0][0]).toBeCloseTo(105.05, 1)
    })

    it('seeks when it is more than a second off', async () => {
      await playingTogether({ at: 100, canNudgeRate: false })
      await advance(5_000)
      player.time -= 1.5

      await advance(1_000)

      expect(player.seek).toHaveBeenCalledTimes(1)
    })
  })

  it('catches up at once when the viewer comes back to the tab', async () => {
    await playingTogether({ at: 100 })
    player.time -= 20 // the browser held the video back while the tab was hidden

    document.dispatchEvent(new Event('visibilitychange'))

    expect(player.seek).toHaveBeenCalledTimes(1)
    expect(player.seek.mock.calls[0][0]).toBeCloseTo(100, 0)
  })
})

describe('the end of the video', () => {
  it('lets the player run to the end and leaves it there', async () => {
    await playingTogether({ at: 595, duration: 600 })

    await advance(8_000)

    expect(player.status).toBe('ended')
    expect(player.seek).not.toHaveBeenCalled()
    expect(player.play).not.toHaveBeenCalled()
    expect(sent).toEqual([])
    expect(blockedChanges).not.toContain(true)
  })

  it('shows the end to someone who joins after the video is over', async () => {
    setup({ duration: 600 })
    player.report('paused')

    roomIs({ playing: true, at: 500, ago: 300_000 })
    await advance(1_500)

    expect(player.seek).toHaveBeenCalledTimes(1)
    expect(player.seek).toHaveBeenCalledWith(600)
    expect(player.play).not.toHaveBeenCalled()
  })

  it('comes back from the end when someone seeks back, and only then plays', async () => {
    await playingTogether({ at: 598, duration: 600 })
    await advance(4_000)
    expect(player.status).toBe('ended')

    roomIs({ playing: true, at: 200 })
    await advance(STEP_MS)

    expect(player.seek).toHaveBeenCalledWith(200)
    expect(player.play).toHaveBeenCalledTimes(1)
    expect(player.status).toBe('playing')
    expect(player.time).toBeGreaterThanOrEqual(200)
  })

  it('shares only play and pause for a live stream, which has no position to agree on', async () => {
    setup({ duration: Infinity })
    player.report('paused')

    roomIs({ playing: true, at: 20, ago: 60_000 })
    await advance(3_000)
    expect(player.play).toHaveBeenCalledTimes(1)

    roomIs({ playing: false, at: 80 })
    expect(player.pause).toHaveBeenCalledTimes(1)
    expect(player.seek).not.toHaveBeenCalled()
  })
})

describe("the viewer's own actions", () => {
  async function pausedTogether({ at = 100, ...options } = {}) {
    setup(options)
    player.report('paused')
    roomIs({ playing: false, at })
    await advance(STEP_MS)
    player.seek.mockClear()
  }

  it('play: starts the player at once and tells the room where it is', async () => {
    await pausedTogether({ at: 100 })

    sync.play()

    expect(player.play).toHaveBeenCalledTimes(1) // within the click, as browsers require
    expect(sent).toEqual([{ playing: true, positionMs: 100_000, version: 1 }])
  })

  it('pause: stops the player at once and tells the room where it stopped', async () => {
    await playingTogether({ at: 100 })
    await advance(2_000)

    sync.pause()

    expect(player.pause).toHaveBeenCalledTimes(1)
    expect(sent).toHaveLength(1)
    expect(sent[0].playing).toBe(false)
    expect(sent[0].positionMs).toBeGreaterThan(101_900)
    expect(sent[0].positionMs).toBeLessThan(102_200)
  })

  it('seek while paused: moves the player and stays paused', async () => {
    await pausedTogether({ at: 100 })

    sync.seek(250)

    expect(player.seek).toHaveBeenCalledWith(250)
    expect(sent).toEqual([{ playing: false, positionMs: 250_000, version: 1 }])
  })

  it('seek while playing: moves the player and keeps playing', async () => {
    await playingTogether({ at: 100 })

    sync.seek(250)

    expect(player.seek).toHaveBeenCalledWith(250)
    expect(sent).toEqual([{ playing: true, positionMs: 250_000, version: 1 }])
    expect(player.pause).not.toHaveBeenCalled()
  })

  it('seek: stays within the video', async () => {
    await pausedTogether({ at: 100, duration: 600 })

    sync.seek(900)
    expect(sent.at(-1)).toEqual({ playing: false, positionMs: 600_000, version: 1 })
    serverAnswers()
    await advance(200)
    sync.seek(-5)
    expect(sent.at(-1)).toEqual({ playing: false, positionMs: 0, version: 2 })
  })

  it('sends whole, non-negative milliseconds, as the backend requires', async () => {
    await pausedTogether({ at: 100 })
    player.time = 12.34567

    sync.play()

    expect(sent).toEqual([{ playing: true, positionMs: 12_346, version: 1 }])
  })

  it('dragging the seek bar moves the player every time, but sends one command at a time', async () => {
    await pausedTogether({ at: 100 })
    // The server answers each command 60 ms after it was sent
    let answeredCount = 0
    let sentAt = []
    const serverKeepsUp = () => {
      while (sentAt.length < sent.length) {
        sentAt.push(Date.now())
      }
      while (answeredCount < sent.length && Date.now() - sentAt[answeredCount] >= 60) {
        serverAnswers(sent[answeredCount])
        answeredCount += 1
      }
    }

    for (let position = 110; position <= 200; position += 10) {
      sync.seek(position) // ten positions in a fifth of a second
      serverKeepsUp()
      await vi.advanceTimersByTimeAsync(20)
      serverKeepsUp()
    }
    for (let i = 0; i < 20; i++) {
      await vi.advanceTimersByTimeAsync(20)
      serverKeepsUp()
    }

    expect(player.seek).toHaveBeenCalledTimes(10)
    expect(sent.length).toBeGreaterThanOrEqual(2)
    expect(sent.length).toBeLessThanOrEqual(4)
    expect(sent[0]).toEqual({ playing: false, positionMs: 110_000, version: 1 }) // the first one at once
    expect(sent.at(-1)).toMatchObject({ playing: false, positionMs: 200_000 }) // and always the last
    // Each made from the state the answer to the one before brought
    expect(sent.map((command) => command.version)).toEqual(sent.map((_, index) => index + 1))
    expect(player.time).toBe(200)
  })

  it('a second action before the first is answered waits, then goes from the newer state', async () => {
    await pausedTogether({ at: 100 })

    sync.play()
    sync.pause() // a double click: the answer to play has not arrived yet
    expect(sent).toEqual([{ playing: true, positionMs: 100_000, version: 1 }])
    expect(player.pause).toHaveBeenCalledTimes(1) // the player follows the viewer at once

    serverAnswers() // play applied: the room is at version 2
    await advance(200)

    expect(sent).toHaveLength(2)
    expect(sent[1]).toMatchObject({ playing: false, version: 2 })
    serverAnswers()
    await advance(2_000)
    expect(player.status).toBe('paused')
  })

  it("follows the viewer's action, not the older state of the room, until the server answers", async () => {
    await playingTogether({ at: 100 })
    await advance(2_000)

    sync.pause()
    await advance(1_500) // the answer is slow

    expect(player.status).toBe('paused') // not started again because "the room is playing"
    expect(player.play).not.toHaveBeenCalled()

    serverAnswers()
    await advance(2_000)
    expect(player.status).toBe('paused')
    expect(sent).toHaveLength(1)
  })

  it('is not pulled back by answers to earlier positions while the seek bar is still moving', async () => {
    await pausedTogether({ at: 100 })

    sync.seek(150)
    const first = sent.at(-1)
    await advance(100)
    sync.seek(300) // queued; the bar has moved on
    serverAnswers(first) // the answer to the first position arrives
    await advance(400)

    // Only the viewer's own two moves: the answer did not move the player back to 150
    expect(player.seek.mock.calls.map(([seconds]) => seconds)).toEqual([150, 300])
    expect(player.time).toBe(300)
    expect(sent.at(-1)).toEqual({ playing: false, positionMs: 300_000, version: 2 })
  })

  it("ends up where the room is when someone else's action came last", async () => {
    await playingTogether({ at: 100 })

    sync.pause()
    serverAnswers() // ours was applied first...
    roomIs({ playing: true, at: 300, by: SOMEONE }) // ...then someone else pressed play elsewhere
    await advance(STEP_MS)

    expect(player.status).toBe('playing')
    expect(player.seek).toHaveBeenLastCalledWith(300)
  })

  it('goes back to the room when its action is never answered', async () => {
    await playingTogether({ at: 100 })

    sync.pause() // lost on the way
    await advance(4_200)

    expect(player.status).toBe('playing')
    expect(player.play).toHaveBeenCalledTimes(1)
  })

  it('goes back to the room at once when the server refuses the action', async () => {
    await playingTogether({ at: 100 })
    sync.pause()

    sync.rejected()
    await advance(STEP_MS)

    expect(player.status).toBe('playing')
  })

  it('does nothing while not connected: an action nobody else gets would split the room', async () => {
    await playingTogether({ at: 100 })
    connected = false

    sync.pause()
    sync.seek(300)

    expect(player.pause).not.toHaveBeenCalled()
    expect(player.seek).not.toHaveBeenCalled()
    expect(sent).toEqual([])
  })

  it('does nothing for a viewer who may not control playback', async () => {
    await playingTogether({ at: 100, canControl: false })

    sync.pause()
    sync.seek(300)
    sync.play()

    expect(player.pause).not.toHaveBeenCalled()
    expect(player.seek).not.toHaveBeenCalled()
    expect(sent).toEqual([])
  })

  it('play at the end starts the video again from the beginning, for everyone', async () => {
    await playingTogether({ at: 598, duration: 600 })
    await advance(4_000)
    expect(player.status).toBe('ended')
    player.play.mockClear()

    sync.play()
    await advance(STEP_MS)

    expect(sent).toEqual([{ playing: true, positionMs: 0, version: 1 }])
    expect(player.seek).toHaveBeenCalledWith(0)
    expect(player.status).toBe('playing')
  })
})

describe('a player that starts or stops on its own', () => {
  // A click inside YouTube's player, a media key on the keyboard, the picture-in-picture window

  it('stopping becomes a pause for the room, for someone who may control playback', async () => {
    await playingTogether({ at: 100 })
    await advance(3_000)

    player.report('paused')

    expect(sent).toHaveLength(1)
    expect(sent[0].playing).toBe(false)
    expect(sent[0].positionMs).toBeGreaterThan(102_900)
    expect(player.play).not.toHaveBeenCalled()
  })

  it('starting becomes a play for the room', async () => {
    setup()
    player.report('paused')
    roomIs({ playing: false, at: 100 })
    await advance(3_000)

    player.report('playing')

    expect(sent).toEqual([{ playing: true, positionMs: 100_000, version: 1 }])
  })

  it('is undone for a viewer who may not control playback', async () => {
    await playingTogether({ at: 100, canControl: false })
    await advance(3_000)

    player.report('paused')
    await advance(STEP_MS)

    expect(sent).toEqual([])
    expect(player.play).toHaveBeenCalledTimes(1)
    expect(player.status).toBe('playing')
  })

  it('is undone while not connected', async () => {
    await playingTogether({ at: 100 })
    await advance(3_000)
    connected = false

    player.report('paused')
    await advance(STEP_MS)

    expect(player.status).toBe('playing')
  })

  it('is not mistaken for the viewer when the player only did what the room said', async () => {
    await playingTogether({ at: 100 }) // the engine started the player
    roomIs({ playing: false, at: 101 }) // the engine pauses it
    await advance(200)
    roomIs({ playing: true, at: 101 }) // and starts it again
    await advance(200)
    roomIs({ playing: true, at: 300 }) // and seeks it
    await advance(200)

    expect(sent).toEqual([])
  })

  it('is not mistaken for the viewer when the player briefly reports a pause around a seek', async () => {
    await playingTogether({ at: 100 })
    await advance(3_000)

    roomIs({ playing: true, at: 300 })
    player.report('paused') // some players do this while they jump
    await advance(STEP_MS)

    expect(sent).toEqual([])
    expect(player.status).toBe('playing')
  })

  it('reaching the end is not a pause', async () => {
    await playingTogether({ at: 590, duration: 600 })

    await advance(12_000)

    expect(player.status).toBe('ended')
    expect(sent).toEqual([])
  })

  it('a pause while the tab is hidden is the browser saving power, not the viewer', async () => {
    await playingTogether({ at: 100 })
    await advance(3_000)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')

    player.report('paused')

    expect(sent).toEqual([])
  })
})

describe('when the browser will not start playback without a click', () => {
  it('says so, and stops asking the player', async () => {
    setup()
    player.allowsPlay = false
    player.report('paused')

    roomIs({ playing: true, at: 100 })
    await advance(5_000)

    expect(blockedChanges).toEqual([true])
    expect(player.play).toHaveBeenCalledTimes(1)
    expect(player.seek).toHaveBeenCalledTimes(1) // and does not keep seeking a stopped player
    expect(sent).toEqual([]) // being stopped by the browser is not a pause for the room
  })

  it('is not taken for a refusal when the start was only interrupted, and tries again', async () => {
    setup()
    player.interrupted = true // say, the room paused and played again while this was loading
    player.report('paused')

    roomIs({ playing: true, at: 100 })
    await advance(STEP_MS)
    player.interrupted = false
    await advance(2_000)

    expect(blockedChanges).toEqual([]) // no "click to join" for this viewer
    expect(player.status).toBe('playing')
  })

  it('joins the room where it is now when the viewer clicks', async () => {
    setup()
    player.allowsPlay = false
    player.report('paused')
    roomIs({ playing: true, at: 100 })
    await advance(5_000)

    player.allowsPlay = true
    sync.resume()
    await advance(STEP_MS)

    expect(blockedChanges).toEqual([true, false])
    expect(player.seek).toHaveBeenLastCalledWith(105)
    expect(player.status).toBe('playing')
    expect(sent).toEqual([])
  })

  it('notices a player that accepts the request but never starts (YouTube)', async () => {
    setup({ canNudgeRate: false })
    player.startsWhenAsked = false
    player.report('paused')

    roomIs({ playing: true, at: 100 })
    await advance(1_500)
    expect(blockedChanges).toEqual([])

    await advance(1_000)
    expect(blockedChanges).toEqual([true])
  })

  it('is over when the viewer starts the player themselves', async () => {
    setup({ canNudgeRate: false })
    player.startsWhenAsked = false
    player.report('paused')
    roomIs({ playing: true, at: 100 })
    await advance(3_000)

    player.report('playing') // they clicked YouTube's own play button
    await advance(STEP_MS)

    expect(blockedChanges).toEqual([true, false])
    expect(sent).toEqual([]) // the room was playing already
    expect(player.seek).toHaveBeenLastCalledWith(103) // and they join where it is now
  })

  it('is over when the room pauses', async () => {
    setup()
    player.allowsPlay = false
    player.report('paused')
    roomIs({ playing: true, at: 100 })
    await advance(1_000)

    roomIs({ playing: false, at: 130 })

    expect(blockedChanges).toEqual([true, false])
    expect(player.seek).toHaveBeenLastCalledWith(130)
  })
})

describe('cleaning up', () => {
  it('stops checking and touching the player', async () => {
    await playingTogether({ at: 100 })
    sync.destroy()
    player.time -= 30

    await advance(5_000)
    document.dispatchEvent(new Event('visibilitychange'))

    expect(player.seek).not.toHaveBeenCalled()
  })
})

describe('playbackDestination', () => {
  it("is where the room's playback commands go", () => {
    expect(playbackDestination('ABC234')).toBe('/app/rooms/ABC234/playback')
  })
})
