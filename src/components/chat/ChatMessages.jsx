import { ArrowDown, CircleAlert } from 'lucide-react'
import { memo, useLayoutEffect, useRef, useState } from 'react'
import { OUTGOING } from '@/features/chat/chatState'
import { formatClock } from '@/utils/formatClock'
import { splitLinks } from '@/utils/linkify'

// Messages from the same person within this time are shown as one block, under one name
const GROUP_WINDOW_MS = 5 * 60 * 1000
// Closer to the bottom than this counts as reading the latest messages
const AT_BOTTOM_PX = 48

/** A message's text. Web addresses become links; everything else is shown exactly as written. */
function MessageText({ text }) {
  return splitLinks(text).map((part, index) =>
    part.href ? (
      <a
        // The parts of one text never change order, so their position identifies them
        key={index}
        href={part.href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="underline underline-offset-2 hover:no-underline"
      >
        {part.text}
      </a>
    ) : (
      part.text
    ),
  )
}

const bubbleClass = (own) =>
  `max-w-[85%] rounded-2xl px-3 py-2 text-sm break-words whitespace-pre-wrap ${
    own ? 'self-end bg-room-accent/25' : 'self-start bg-muted'
  }`

// Memoized: a message never changes once shown, so a new one arriving renders only itself
// (link detection included) instead of every message on screen
const Message = memo(function Message({ message, own, isHost, showHeader }) {
  return (
    <li className={`flex flex-col ${showHeader ? 'mt-3 first:mt-0' : 'mt-1'}`}>
      {showHeader && (
        <p
          className={`mb-1 flex items-baseline gap-2 text-xs text-muted-foreground ${own ? 'self-end' : ''}`}
        >
          <span className="max-w-40 truncate font-medium text-foreground">
            {own ? 'You' : message.senderName}
          </span>
          {isHost && <span className="text-brand">Host</span>}
          <time dateTime={new Date(message.sentAt).toISOString()}>
            {formatClock(message.sentAt)}
          </time>
        </p>
      )}
      <p className={bubbleClass(own)}>
        <MessageText text={message.text} />
      </p>
    </li>
  )
})

/** One of the viewer's own messages that the room has not shown back yet. */
const OutgoingMessage = memo(function OutgoingMessage({ entry, onRetry, onDiscard }) {
  const failed = entry.status === OUTGOING.failed
  return (
    <li className="mt-1 flex flex-col">
      <p className={`${bubbleClass(true)} ${failed ? 'ring-1 ring-destructive/60' : 'opacity-60'}`}>
        <MessageText text={entry.text} />
      </p>
      {failed ? (
        <div className="mt-1 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs">
          <p role="alert" className="flex items-center gap-1 text-destructive">
            <CircleAlert className="size-3.5 shrink-0" aria-hidden />
            {entry.reason}
          </p>
          <button
            type="button"
            className="font-medium underline underline-offset-2"
            onClick={() => onRetry(entry.key)}
          >
            Try again
          </button>
          <button
            type="button"
            className="text-muted-foreground underline underline-offset-2"
            onClick={() => onDiscard(entry.key)}
          >
            Remove
          </button>
        </div>
      ) : (
        <p className="mt-1 self-end text-xs text-muted-foreground">Sending…</p>
      )}
    </li>
  )
})

/** How many messages came after the one with this id (all of them if it is gone, or was none). */
function messagesAfter(messages, id) {
  const index = id === null ? -1 : messages.findIndex((message) => message.id === id)
  return index === -1 ? messages.length : messages.length - 1 - index
}

/**
 * The conversation: the room's messages, then the viewer's own that are still on their way.
 *
 * It stays at the newest message as long as the viewer is reading there. Once they scroll up to
 * read older ones it leaves them be, and offers a way back down when something new arrives.
 */
export function ChatMessages({
  messages,
  outgoing,
  loaded,
  currentUserId,
  hostId,
  onRetry,
  onDiscard,
}) {
  const list = useRef(null)
  const sentBefore = useRef(outgoing.length)
  // null while at the bottom; otherwise { lastId }: the newest message when the viewer scrolled up.
  // By id, not by count: once the oldest messages are dropped, the count stays the same
  const [leftAt, setLeftAt] = useState(null)
  const newestId = messages.at(-1)?.id ?? null
  const unseen = leftAt === null ? 0 : messagesAfter(messages, leftAt.lastId)

  const scrollToBottom = () => {
    list.current.scrollTop = list.current.scrollHeight
  }

  useLayoutEffect(() => {
    // Sending something always brings the viewer back to it
    const justSent = outgoing.length > sentBefore.current
    sentBefore.current = outgoing.length
    if (leftAt === null || justSent) {
      scrollToBottom()
    }
  }, [newestId, outgoing.length, leftAt, loaded])

  const onScroll = () => {
    const { scrollHeight, scrollTop, clientHeight } = list.current
    const atBottom = scrollHeight - scrollTop - clientHeight < AT_BOTTOM_PX
    if (atBottom && leftAt !== null) {
      setLeftAt(null)
    } else if (!atBottom && leftAt === null) {
      setLeftAt({ lastId: newestId })
    }
  }

  const isEmpty = messages.length === 0 && outgoing.length === 0

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={list}
        onScroll={onScroll}
        role="log"
        aria-label="Messages"
        tabIndex={0}
        className="h-full overflow-y-auto px-4 py-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        {!loaded && (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading messages…</p>
        )}
        {loaded && isEmpty && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No messages yet. Say hello to the room.
          </p>
        )}
        <ul className="flex flex-col">
          {messages.map((message, index) => {
            const previous = messages[index - 1]
            const showHeader =
              !previous ||
              previous.senderId !== message.senderId ||
              message.sentAt - previous.sentAt > GROUP_WINDOW_MS
            return (
              <Message
                key={message.id}
                message={message}
                own={message.senderId === currentUserId}
                isHost={message.senderId === hostId}
                showHeader={showHeader}
              />
            )
          })}
          {outgoing.map((entry) => (
            <OutgoingMessage
              key={`outgoing-${entry.key}`}
              entry={entry}
              onRetry={onRetry}
              onDiscard={onDiscard}
            />
          ))}
        </ul>
      </div>

      {unseen > 0 && (
        <button
          type="button"
          onClick={scrollToBottom}
          className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ArrowDown className="size-3.5" aria-hidden />
          {unseen === 1 ? '1 new message' : `${unseen} new messages`}
        </button>
      )}
    </div>
  )
}
