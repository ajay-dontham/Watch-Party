import { useCallback, useEffect, useReducer, useRef } from 'react'
import { CHAT_MAX_LENGTH, CHAT_SEND_TIMEOUT_MS } from '@/constants/chat'
import {
  chatDestination,
  chatReducer,
  chatTopic,
  INITIAL_CHAT,
  OUTGOING,
  refusalReason,
} from '@/features/chat/chatState'
import { SOCKET_STATUS } from '@/services/websocket/roomSocket'
import { useAuthStore } from '@/stores/authStore'
import { useRoomStore } from '@/stores/roomStore'

/**
 * The chat of the room that is open, over the room's live connection.
 *
 * Returns:
 *   messages   what the room has said, oldest first
 *   outgoing   this viewer's messages the room has not shown back yet (see chatState.js)
 *   loaded     whether the history has arrived
 *   connected  whether a message can be sent right now
 *   send(text)    sends a message; false when it could not be sent (empty, too long, offline)
 *   retry(key)    sends a failed message again
 *   discard(key)  removes a failed message
 */
export function useChat(code) {
  const userId = useAuthStore((auth) => auth.user?.id)
  const socket = useRoomStore((room) => room.socket)
  const connected = useRoomStore((room) => room.connection === SOCKET_STATUS.connected)
  const [state, dispatch] = useReducer(chatReducer, INITIAL_CHAT)
  const nextKey = useRef(0)

  useEffect(() => {
    if (!socket) {
      return undefined
    }
    const stops = [
      // Live messages first, so nothing falls between the history and what comes after it
      socket.subscribe(chatTopic(code), (message) =>
        dispatch({ type: 'received', message, userId }),
      ),
      socket.subscribe(chatDestination(code), (history) =>
        dispatch({ type: 'history', messages: Array.isArray(history) ? history : [], userId }),
      ),
      socket.onRefused(chatDestination(code), (message) =>
        dispatch({ type: 'refused', reason: refusalReason(message) }),
      ),
    ]
    return () => stops.forEach((stop) => stop())
  }, [socket, code, userId])

  // A message normally comes back within a moment. One that does not was lost on the way.
  const waiting = state.outgoing.find(({ status }) => status === OUTGOING.sending)
  useEffect(() => {
    if (!waiting) {
      return undefined
    }
    const remaining = waiting.at + CHAT_SEND_TIMEOUT_MS - Date.now()
    const timer = setTimeout(
      () => dispatch({ type: 'timed-out', key: waiting.key }),
      Math.max(remaining, 0),
    )
    return () => clearTimeout(timer)
  }, [waiting])

  const transmit = useCallback(
    (text) => useRoomStore.getState().socket?.send(chatDestination(code), { text }) ?? false,
    [code],
  )

  const send = useCallback(
    (text) => {
      const trimmed = text.trim()
      if (!trimmed || trimmed.length > CHAT_MAX_LENGTH || !transmit(trimmed)) {
        return false
      }
      nextKey.current += 1
      dispatch({ type: 'sent', key: nextKey.current, text: trimmed, at: Date.now() })
      return true
    },
    [transmit],
  )

  const retry = useCallback(
    (key) => {
      const failed = state.outgoing.find((entry) => entry.key === key)
      if (failed && transmit(failed.text)) {
        dispatch({ type: 'retried', key, at: Date.now() })
      }
    },
    [state.outgoing, transmit],
  )

  const discard = useCallback((key) => dispatch({ type: 'discarded', key }), [])

  return {
    messages: state.messages,
    outgoing: state.outgoing,
    loaded: state.loaded,
    connected,
    send,
    retry,
    discard,
  }
}
