import { act } from '@testing-library/react'
import { vi } from 'vitest'
import { INITIAL_PLAYER_STATE } from '@/services/video/playerState'

/*
 * A stand-in for the real players (services/video/createPlayer) in component and page tests:
 * jsdom cannot play video. Use it with:
 *
 *   vi.mock('@/services/video/createPlayer', async () => {
 *     const { createFakePlayer } = await import('@/test/fakeVideoPlayer')
 *     return { createPlayer: createFakePlayer }
 *   })
 *
 * It follows the same contract (see playerState.js) and behaves like a video that always works:
 * play() plays, seek() moves, and while playing it keeps time. A test plays the browser's part
 * with `ready()`, `report()` and `fail()`.
 */

/** Every player the app created, oldest first. Cleared by `resetFakePlayers()`. */
export const fakePlayers = []

export function resetFakePlayers() {
  fakePlayers.length = 0
}

export function createFakePlayer(mount, source, onChange) {
  let state = INITIAL_PLAYER_STATE
  // While playing, the position moves on from `position` at the moment `since`
  let position = 0
  let since = Date.now()

  const currentTime = () =>
    state.status === 'playing'
      ? position + ((Date.now() - since) / 1000) * state.playbackRate
      : position
  const moveTo = (seconds) => {
    position = seconds
    since = Date.now()
  }
  const update = (patch) => {
    if ('currentTime' in patch) {
      moveTo(patch.currentTime)
    } else {
      moveTo(currentTime()) // a change of status or speed starts a new stretch
    }
    state = { ...state, ...patch, currentTime: position }
    if (!player.destroyed) {
      onChange(state)
    }
  }

  const player = {
    mount,
    source,
    destroyed: false,
    /** Set to false to act like a browser that blocks playback. */
    allowsPlay: true,

    play: vi.fn(async () => {
      if (player.allowsPlay) {
        update({ status: 'playing' })
      }
      return player.allowsPlay
    }),
    pause: vi.fn(() => update({ status: 'paused' })),
    seek: vi.fn((seconds) => update({ currentTime: seconds })),
    setVolume: vi.fn((volume) => update({ volume, muted: volume > 0 ? false : state.muted })),
    setMuted: vi.fn((muted) => update({ muted })),
    setPlaybackRate: vi.fn((playbackRate) => update({ playbackRate })),
    getCurrentTime: currentTime,
    destroy: vi.fn(() => {
      player.destroyed = true
    }),

    /** The player's status right now. */
    get status() {
      return state.status
    },

    // ---- the browser's part ----
    /** The video has loaded and can be played. */
    ready({ duration = 120 } = {}) {
      act(() => update({ status: 'paused', duration }))
    },
    /** Anything else about the playback changes. */
    report(patch) {
      act(() => update(patch))
    },
    /** The video cannot be played. */
    fail(message) {
      act(() => update({ status: 'error', error: message }))
    },
  }

  fakePlayers.push(player)
  return player
}
