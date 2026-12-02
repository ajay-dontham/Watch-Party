// What the backend accepts for a chat message (see ChatRequest.java), and how much it keeps.

/** Longest message, in characters. */
export const CHAT_MAX_LENGTH = 500

/** The backend keeps the room's last 100 messages for people who join later; this page keeps more. */
export const CHAT_KEPT_MESSAGES = 300

/** A message the room has not shown back after this long counts as not delivered. */
export const CHAT_SEND_TIMEOUT_MS = 8_000
