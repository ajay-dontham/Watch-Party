import { create } from 'zustand'
import { INITIAL_PLAYER_STATE } from '@/services/video/playerState'

// This listener's volume, kept between visits and rooms: { volume: 0..1, muted }
const VOLUME_KEY = 'watch-party.music-volume'
const DEFAULT_VOLUME = { volume: 1, muted: false }

const clamp = (value) => Math.min(Math.max(value, 0), 1)

function loadVolume() {
  try {
    const saved = JSON.parse(localStorage.getItem(VOLUME_KEY))
    if (saved && Number.isFinite(saved.volume)) {
      return { volume: clamp(saved.volume), muted: Boolean(saved.muted) }
    }
  } catch {
    // unreadable or unavailable (a private window, say): the default
  }
  return DEFAULT_VOLUME
}

function saveVolume(preference) {
  try {
    localStorage.setItem(VOLUME_KEY, JSON.stringify(preference))
  } catch {
    // as above: the volume then lasts for this visit only
  }
}

/**
 * The music room's player, for the parts of the room that show or control it.
 *
 * It lives in a store, not in React state, because the player reports its position several times
 * a second: only what shows the position (the progress bar, the lyrics) subscribes to it, so the
 * rest of the room does not render again with every tick.
 *
 * player    the state of the player of the current track (see services/video/playerState.js)
 * playerKey which recording that player is (resolveTrackSource's `key`): when the song changes,
 *           the store may still hold the last song's player for a moment
 * controls  { play(), pause(), seek(seconds), resume() } for the room's buttons: they act for the
 *           whole room (see MusicPlayerHost); null while nothing can play
 * blocked   the room is playing, but this browser will not start the sound until the listener
 *           clicks (then: controls.resume(), from that click)
 * buffering { [userId]: true } for the people in the room whose player is waiting for data
 * volume    this listener's own volume (0..1) and whether it is muted. Never shared with the room
 * muted
 */
export const useMusicPlayerStore = create((set, get) => ({
  player: INITIAL_PLAYER_STATE,
  playerKey: null,
  controls: null,
  blocked: false,
  buffering: {},
  ...loadVolume(),

  /** `key`: the recording the player plays (resolveTrackSource's `key`); null when none. */
  setPlayer: (player, key = null) => set({ player, playerKey: key }),
  setControls: (controls) => set({ controls }),
  setBlocked: (blocked) => set({ blocked }),
  setBuffering: (userId, buffering) => {
    const others = { ...get().buffering }
    delete others[userId]
    set({ buffering: buffering ? { ...others, [userId]: true } : others })
  },
  clearBuffering: () => set({ buffering: {} }),
  setVolume: (volume) => {
    const next = { volume: clamp(volume), muted: volume > 0 ? false : get().muted }
    saveVolume(next)
    set(next)
  },
  setMuted: (muted) => {
    const next = { volume: get().volume, muted }
    saveVolume(next)
    set(next)
  },
  /** For a room that is left: nothing is loaded; the volume is read again from where it is kept. */
  reset: () =>
    set({
      player: INITIAL_PLAYER_STATE,
      playerKey: null,
      controls: null,
      blocked: false,
      buffering: {},
      ...loadVolume(),
    }),
}))
