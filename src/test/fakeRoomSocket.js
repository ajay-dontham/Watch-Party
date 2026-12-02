import { vi } from 'vitest'

/*
 * A stand-in for services/websocket/roomSocket in page tests. Use it with:
 *
 *   vi.mock('@/services/websocket/roomSocket', async (original) => {
 *     const { createFakeRoomSocket } = await import('@/test/fakeRoomSocket')
 *     return { ...(await original()), createRoomSocket: createFakeRoomSocket }
 *   })
 *
 * The page talks to it exactly as to the real one. A test plays the server through the extra
 * methods: `open()`, `emit()`, `refuse()`, `drop()` and `end()`.
 */

/** Every socket the app created, oldest first. Cleared by `resetFakeRoomSockets()`. */
export const fakeRoomSockets = []

export function resetFakeRoomSockets() {
  fakeRoomSockets.length = 0
}

export function createFakeRoomSocket(options) {
  const handlers = new Map()
  const refusalHandlers = new Map()
  let lastSentTo = null

  const socket = {
    code: options.code,
    sent: [],
    connect: vi.fn(),
    disconnect: vi.fn(),
    subscribe(destination, handler) {
      if (!handlers.has(destination)) {
        handlers.set(destination, new Set())
      }
      handlers.get(destination).add(handler)
      return () => handlers.get(destination)?.delete(handler)
    },
    send(destination, body) {
      if (!socket.connected) {
        return false
      }
      socket.sent.push({ destination, body })
      if (refusalHandlers.has(destination)) {
        lastSentTo = destination
      }
      return true
    },
    onRefused(destination, handler) {
      if (!refusalHandlers.has(destination)) {
        refusalHandlers.set(destination, new Set())
      }
      refusalHandlers.get(destination).add(handler)
      return () => refusalHandlers.get(destination)?.delete(handler)
    },
    /** Like the real one: false until `open()`, and again after `drop()` or `end()`. */
    connected: false,

    // ---- the server's part ----
    /** The connection is (re)established. */
    open() {
      socket.connected = true
      options.onStatusChange?.('connected')
      options.onConnected?.()
    },
    /** A message arrives on a destination. */
    emit(destination, body) {
      handlers.get(destination)?.forEach((handler) => handler(body))
    },
    /** The connection drops and the socket starts reconnecting. */
    drop() {
      socket.connected = false
      options.onStatusChange('reconnecting')
    },
    /** The backend refuses the message that was sent last, with this reason. */
    refuse(message) {
      refusalHandlers.get(lastSentTo)?.forEach((handler) => handler(message))
    },
    /** The connection is over for good: 'room-closed', 'left' or 'signed-out'. */
    end(reason) {
      socket.connected = false
      options.onStatusChange('ended')
      options.onEnded(reason)
    },
    listenerCount(destination) {
      return handlers.get(destination)?.size ?? 0
    },
  }

  fakeRoomSockets.push(socket)
  return socket
}
