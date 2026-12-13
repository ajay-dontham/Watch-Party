import { memo } from 'react'
import { ChatComposer } from '@/components/chat/ChatComposer'
import { ChatMessages } from '@/components/chat/ChatMessages'
import { useChat } from '@/features/chat/useChat'

/**
 * The room's chat: the conversation and the box to write in.
 *
 * @param hostId        to mark the host's messages
 * @param currentUserId to show the viewer's own messages as theirs
 * @param bare          inside a tab (the music room's): no frame of its own, the tab names it
 *
 * Memoized: the room page re-renders whenever someone comes or goes, which says nothing new to
 * the chat (its props are plain values).
 */
export const ChatPanel = memo(function ChatPanel({ code, hostId, currentUserId, bare = false }) {
  const chat = useChat(code)

  return (
    <section
      aria-labelledby="chat-heading"
      className={
        bare
          ? 'flex h-[26rem] flex-col'
          : 'flex h-[28rem] flex-col rounded-2xl border bg-card lg:h-[32rem]'
      }
    >
      <h2 id="chat-heading" className={bare ? 'sr-only' : 'border-b px-5 py-3 font-medium'}>
        Chat
      </h2>
      <ChatMessages
        messages={chat.messages}
        outgoing={chat.outgoing}
        loaded={chat.loaded}
        currentUserId={currentUserId}
        hostId={hostId}
        onRetry={chat.retry}
        onDiscard={chat.discard}
      />
      <ChatComposer connected={chat.connected} onSend={chat.send} />
    </section>
  )
})
