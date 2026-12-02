import { create } from 'zustand'
import { SOCKET_STATUS } from '@/services/websocket/roomSocket'

/** Why the room is over for this viewer. */
export const ROOM_ENDED = {
  hostLeft: 'host-left',
  hostTimeout: 'host-timeout',
  /** Closed, but the reason did not reach us (for example we were reconnecting at the time). */
  closed: 'closed',
  /** This viewer is no longer a participant, for example they left in another tab. */
  left: 'left',
}

const INITIAL = {
  connection: SOCKET_STATUS.connecting,
  hostAway: null,
  ended: null,
  socket: null,
  clockOffset: null,
}

/**
 * The live state of the room that is open on screen: things that come from the WebSocket
 * connection and are not part of the room data itself (which lives in the query cache).
 *
 * connection   a SOCKET_STATUS value
 * hostAway     null, or { closesAt } while the host is disconnected: the local time (ms) at which
 *              the room closes unless they return
 * ended        null, or a ROOM_ENDED value once the room is over for this viewer
 * socket       the room's connection (see roomSocket.js), for features that send or listen on it;
 *              null while no room is open
 * clockOffset  milliseconds to add to this device's clock to get the server's; null until measured
 */
export const useRoomStore = create((set) => ({
  ...INITIAL,

  setConnection: (connection) => set({ connection }),
  setHostAway: (hostAway) => set({ hostAway }),
  // The first reason wins: a later, vaguer one (the socket closing) must not replace it
  setEnded: (reason) => set((state) => (state.ended ? state : { ended: reason, hostAway: null })),
  setSocket: (socket) => set({ socket }),
  setClockOffset: (clockOffset) => set({ clockOffset }),
  reset: () => set(INITIAL),
}))

/** The server's time right now (epoch ms), or null while the clock offset is not known yet. */
export function serverNow() {
  const { clockOffset } = useRoomStore.getState()
  return clockOffset === null ? null : Date.now() + clockOffset
}
