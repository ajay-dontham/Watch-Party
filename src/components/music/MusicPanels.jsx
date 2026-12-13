import { Tabs } from 'radix-ui'
import { ChatPanel } from '@/components/chat/ChatPanel'
import { LyricsPanel } from '@/components/music/LyricsPanel'
import { ParticipantList } from '@/components/room/ParticipantList'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'

const triggerClass =
  'relative inline-flex min-h-11 items-center gap-2 pb-3 text-[15px] font-semibold text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[state=active]:text-foreground ' +
  'after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-room-accent after:transition-transform after:duration-300 data-[state=active]:after:scale-x-100 motion-reduce:after:transition-none'

const contentClass =
  'pt-6 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-[state=active]:motion-safe:animate-in data-[state=active]:motion-safe:fade-in data-[state=active]:motion-safe:slide-in-from-bottom-2 data-[state=active]:motion-safe:duration-300'

function Count({ children }) {
  return <span className="text-sm font-normal text-muted-foreground tabular-nums">{children}</span>
}

/** The people in the room, marking who is waiting for their player (only this list follows that). */
function People({ room, user }) {
  const buffering = useMusicPlayerStore((state) => state.buffering)
  return (
    <ParticipantList
      participants={room.participants}
      hostId={room.hostId}
      currentUserId={user.id}
      maxParticipants={room.maxParticipants}
      framed={false}
      buffering={buffering}
    />
  )
}

/**
 * Beside the song: its lyrics, the chat and the people in the room, one at a time. They sit
 * beside the player, not around it: switching between them never touches the music. The chat
 * stays mounted when another tab is shown, so no message is missed.
 */
export function MusicPanels({ room, user, controller }) {
  return (
    <Tabs.Root defaultValue="lyrics" className="min-w-0">
      <Tabs.List
        aria-label="Lyrics, chat and people"
        className="flex gap-7 overflow-x-auto border-b border-white/15"
      >
        <Tabs.Trigger value="lyrics" className={triggerClass}>
          Lyrics
        </Tabs.Trigger>
        <Tabs.Trigger value="chat" className={triggerClass}>
          Chat
        </Tabs.Trigger>
        <Tabs.Trigger value="people" className={triggerClass}>
          People
          <Count>{room.participants.length}</Count>
        </Tabs.Trigger>
      </Tabs.List>

      <Tabs.Content value="lyrics" className={contentClass}>
        <LyricsPanel code={room.code} track={controller.track} />
      </Tabs.Content>
      <Tabs.Content
        value="chat"
        forceMount
        className={`${contentClass} data-[state=inactive]:hidden`}
      >
        <ChatPanel code={room.code} hostId={room.hostId} currentUserId={user.id} bare />
      </Tabs.Content>
      <Tabs.Content value="people" className={contentClass}>
        <People room={room} user={user} />
      </Tabs.Content>
    </Tabs.Root>
  )
}
