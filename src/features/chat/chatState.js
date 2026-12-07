import { CHAT_KEPT_MESSAGES } from '@/constants/chat'

/*
 * The chat of the room that is open, as this page knows it.
 *
 * The backend's contract (see ChatService.java and API.md):
 *   - send { text } to /app/rooms/{code}/chat; the backend adds who and when, stores the message
 *     and broadcasts it to everyone, the sender included, on /topic/rooms/{code}/chat;
 *   - subscribing to /app/rooms/{code}/chat is answered once with the recent messages, oldest
 *     first (after every reconnection too, which is how missed messages are caught up on);
 *   - a message is { id, senderId, senderName, text, sentAt } with `sentAt` in epoch milliseconds.
 *
 * State:
 *   messages  what the room has said, oldest first, each one once
 *   outgoing  this viewer's messages that the room has not shown back yet:
 *             { key, text, at, status: 'sending' | 'failed', reason? }
 *   loaded    whether the history has arrived at least once
 */

export const chatTopic = (code) => `/topic/rooms/${code}/chat`
/** Send messages here. Subscribing to it is answered with the recent history. */
export const chatDestination = (code) => `/app/rooms/${code}/chat`

export const OUTGOING = { sending: 'sending', failed: 'failed' }

export const NOT_DELIVERED = 'Not delivered. Check your connection and try again.'

export const INITIAL_CHAT = { messages: [], outgoing: [], loaded: false }

const isMessage = (value) =>
  Boolean(value) && typeof value.id === 'string' && typeof value.text === 'string'

/**
 * Adds messages from the room. A message can arrive twice (live, and again in the history after
 * a reconnection), so each id is kept once. A new message from this viewer is the room showing
 * back something they sent: the oldest waiting copy with the same text is done.
 */
function absorb(state, incoming, userId) {
  const known = new Set(state.messages.map(({ id }) => id))
  const added = incoming.filter((message) => isMessage(message) && !known.has(message.id))
  if (added.length === 0) {
    return state
  }

  let { outgoing } = state
  for (const message of added) {
    if (message.senderId === userId) {
      // The copy still being sent, or else one that timed out here: it may have arrived after
      // all (the history after a slow reconnection shows it). A copy the room refused did not.
      const sameText = ({ text }) => text === message.text
      const delivered =
        outgoing.find((entry) => entry.status === OUTGOING.sending && sameText(entry)) ??
        outgoing.find(
          (entry) =>
            entry.status === OUTGOING.failed && entry.reason === NOT_DELIVERED && sameText(entry),
        )
      if (delivered) {
        outgoing = outgoing.filter((entry) => entry !== delivered)
      }
    }
  }

  // Sorting is stable: messages sent in the same millisecond keep the order they arrived in
  const messages = [...state.messages, ...added]
    .sort((a, b) => a.sentAt - b.sentAt)
    .slice(-CHAT_KEPT_MESSAGES)
  return { ...state, messages, outgoing }
}

const update = (outgoing, key, change) =>
  outgoing.map((entry) => (entry.key === key ? { ...entry, ...change } : entry))

export function chatReducer(state, action) {
  switch (action.type) {
    /** The recent history: { messages, userId }. */
    case 'history':
      return { ...absorb(state, action.messages, action.userId), loaded: true }

    /** One live message: { message, userId }. */
    case 'received':
      return absorb(state, [action.message], action.userId)

    /** This viewer sent a message: { key, text, at }. */
    case 'sent':
      return {
        ...state,
        outgoing: [
          ...state.outgoing,
          { key: action.key, text: action.text, at: action.at, status: OUTGOING.sending },
        ],
      }

    /** The backend refused a message; it does not say which, so it is the oldest one waiting: { reason }. */
    case 'refused': {
      const refused = state.outgoing.find(({ status }) => status === OUTGOING.sending)
      if (!refused) {
        return state
      }
      return {
        ...state,
        outgoing: update(state.outgoing, refused.key, {
          status: OUTGOING.failed,
          reason: action.reason,
        }),
      }
    }

    /** Nothing came back for a message: { key }. */
    case 'timed-out':
      return {
        ...state,
        outgoing: update(state.outgoing, action.key, {
          status: OUTGOING.failed,
          reason: NOT_DELIVERED,
        }),
      }

    /** A failed message was sent again: { key, at }. */
    case 'retried':
      return {
        ...state,
        outgoing: update(state.outgoing, action.key, {
          status: OUTGOING.sending,
          at: action.at,
          reason: undefined,
        }),
      }

    /** A failed message was removed by the viewer: { key }. */
    case 'discarded':
      return { ...state, outgoing: state.outgoing.filter(({ key }) => key !== action.key) }

    default:
      return state
  }
}

/** What the backend says when it refuses a message, without the field name it puts in front. */
export function refusalReason(message) {
  return (message || 'The message could not be sent.').replace(/^text:\s*/, '')
}
