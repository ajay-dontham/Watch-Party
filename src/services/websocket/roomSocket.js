import { Client, TickerStrategy } from '@stomp/stompjs'
import { WS_URL } from '@/constants/config'

/*
 * One live connection to one room (STOMP over a native WebSocket).
 *
 * The backend's contract (see StompAuthChannelInterceptor):
 *   - the access token and the room code travel in the STOMP CONNECT frame, never in the URL;
 *   - a connection may only use its own room's destinations;
 *   - a rejected frame is answered with a STOMP ERROR frame and the socket is closed;
 *   - a message it accepts but cannot act on (not allowed, not valid) is answered privately on
 *     /user/queue/errors with { message }, and the connection stays open;
 *   - the server closes the socket with code 4000 when the room closes and 4001 when you left it.
 *
 * This module knows nothing about React or the app's state: it reports through callbacks.
 */

export const SOCKET_STATUS = {
  connecting: 'connecting',
  connected: 'connected',
  /** The connection dropped and is being re-established automatically. */
  reconnecting: 'reconnecting',
  /** Over for good: the room is gone, you left, or you are signed out. No more reconnecting. */
  ended: 'ended',
}

export const SOCKET_END = {
  roomClosed: 'room-closed',
  left: 'left',
  signedOut: 'signed-out',
}

/** Where the backend answers a message it refused: { message }. */
export const REFUSALS = '/user/queue/errors'

const CLOSE_CODE_ROOM_CLOSED = 4000
const CLOSE_CODE_LEFT_ROOM = 4001
const RECONNECT_DELAY_MS = 2_000 // well inside the host's 30 second grace period
const HEARTBEAT_MS = 10_000 // what the backend expects
const CONNECTION_TIMEOUT_MS = 10_000

/**
 * @param code            the room's code
 * @param getAccessToken  async; returns a token that is valid right now (called before every attempt,
 *                        so a reconnect after a long time uses a fresh one)
 * @param onStatusChange  called with a SOCKET_STATUS value
 * @param onConnected     called after every successful (re)connection
 * @param onEnded         called once with a SOCKET_END value when the connection is over for good
 */
/**
 * `getAccessToken()` gives a token for connecting; `renewAccessToken()` gets a new one, used
 * after the server refused the token it was given (it may have been revoked or expired early).
 */
export function createRoomSocket({
  code,
  getAccessToken,
  renewAccessToken = getAccessToken,
  onStatusChange,
  onConnected,
  onEnded,
}) {
  // destination -> Set of handlers. Kept across reconnects; each destination is subscribed to
  // on the broker exactly once per connection, however many handlers listen.
  const handlers = new Map()
  const brokerSubscriptions = new Map()
  // destination -> Set of handlers for messages sent there that the backend refused
  const refusalHandlers = new Map()
  let lastSentTo = null
  let stopListeningToRefusals = null
  let finished = false
  let tokenRefused = false

  function setStatus(status) {
    onStatusChange?.(status)
  }

  function end(reason) {
    if (finished) {
      return
    }
    finished = true
    setStatus(SOCKET_STATUS.ended)
    onEnded?.(reason)
    client.deactivate()
  }

  function subscribeOnBroker(destination) {
    const subscription = client.subscribe(destination, (message) => {
      let body
      try {
        body = JSON.parse(message.body)
      } catch {
        return // not ours to understand; ignore rather than break the other handlers
      }
      handlers.get(destination)?.forEach((handler) => handler(body))
    })
    brokerSubscriptions.set(destination, subscription)
  }

  const client = new Client({
    brokerURL: WS_URL,
    reconnectDelay: RECONNECT_DELAY_MS,
    heartbeatIncoming: HEARTBEAT_MS,
    heartbeatOutgoing: HEARTBEAT_MS,
    // From a worker: browsers slow ordinary timers down to about once a minute in a tab that has
    // been in the background for a while, which is slower than the server waits for a heartbeat
    heartbeatStrategy:
      typeof Worker === 'undefined' ? TickerStrategy.Interval : TickerStrategy.Worker,
    connectionTimeout: CONNECTION_TIMEOUT_MS,

    beforeConnect: async () => {
      try {
        const token = tokenRefused ? await renewAccessToken() : await getAccessToken()
        tokenRefused = false
        client.connectHeaders = { Authorization: `Bearer ${token}`, room: code }
      } catch (error) {
        if (error?.status === 401) {
          end(SOCKET_END.signedOut)
        }
        // Otherwise (offline, server down) this attempt fails and the next one tries again
      }
    },

    onConnect: () => {
      brokerSubscriptions.clear() // subscriptions do not survive a reconnect
      for (const destination of handlers.keys()) {
        subscribeOnBroker(destination)
      }
      setStatus(SOCKET_STATUS.connected)
      onConnected?.()
    },

    onStompError: (frame) => {
      const reason = frame.headers?.message ?? ''
      if (reason.includes('Room not found')) {
        end(SOCKET_END.roomClosed)
      } else if (reason.includes('Join the room')) {
        end(SOCKET_END.left) // no longer a participant
      } else if (reason.includes('token')) {
        tokenRefused = true // the next attempt asks for a new one instead of trying this one again
      }
      // Anything else is retried as it is
    },

    onWebSocketClose: (event) => {
      if (finished) {
        return
      }
      if (event?.code === CLOSE_CODE_ROOM_CLOSED) {
        end(SOCKET_END.roomClosed)
      } else if (event?.code === CLOSE_CODE_LEFT_ROOM) {
        end(SOCKET_END.left)
      } else {
        setStatus(SOCKET_STATUS.reconnecting)
      }
    },
  })

  const socket = {
    /** Starts connecting, and keeps the connection alive until `disconnect()` or it ends. */
    connect() {
      if (finished || client.active) {
        return
      }
      setStatus(SOCKET_STATUS.connecting)
      client.activate()
    },

    /** Closes the connection on purpose. No callbacks fire afterwards. */
    disconnect() {
      finished = true
      handlers.clear()
      brokerSubscriptions.clear()
      refusalHandlers.clear()
      stopListeningToRefusals = null
      return client.deactivate()
    },

    /**
     * Listens to a destination; `handler` receives each message's parsed JSON body.
     * Works before the connection is up and keeps working across reconnects.
     * Returns a function that stops listening.
     */
    subscribe(destination, handler) {
      if (!handlers.has(destination)) {
        handlers.set(destination, new Set())
        if (client.connected) {
          subscribeOnBroker(destination)
        }
      }
      handlers.get(destination).add(handler)

      return () => {
        const listeners = handlers.get(destination)
        listeners?.delete(handler)
        if (listeners?.size === 0) {
          handlers.delete(destination)
          if (client.connected) {
            brokerSubscriptions.get(destination)?.unsubscribe()
          }
          brokerSubscriptions.delete(destination)
        }
      }
    },

    /** Sends a JSON message. Returns false, without sending, while not connected. */
    send(destination, body) {
      if (!client.connected) {
        return false
      }
      client.publish({ destination, body: JSON.stringify(body) })
      if (refusalHandlers.has(destination)) {
        lastSentTo = destination
      }
      return true
    },

    /**
     * Listens for the backend refusing a message that was sent to `destination`; `handler`
     * receives its reason. Returns a function that stops listening.
     *
     * The backend's answer says why, and where the refused message was sent. (A backend that
     * does not say where is taken to mean the destination sent to last, among those somebody
     * listens for: its answer comes right after that message.)
     */
    onRefused(destination, handler) {
      if (!refusalHandlers.has(destination)) {
        refusalHandlers.set(destination, new Set())
      }
      refusalHandlers.get(destination).add(handler)
      stopListeningToRefusals ??= socket.subscribe(REFUSALS, ({ message, destination: about }) => {
        refusalHandlers.get(about ?? lastSentTo)?.forEach((listener) => listener(message ?? ''))
      })

      return () => {
        const listeners = refusalHandlers.get(destination)
        listeners?.delete(handler)
        if (listeners?.size === 0) {
          refusalHandlers.delete(destination)
        }
        if (refusalHandlers.size === 0) {
          stopListeningToRefusals?.()
          stopListeningToRefusals = null
        }
      }
    },
  }

  return socket
}
