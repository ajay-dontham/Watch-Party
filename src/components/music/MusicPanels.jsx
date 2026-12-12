import { ListMusic, MicVocal, Users } from 'lucide-react'
import { Tabs } from 'radix-ui'
import { LyricsPanel } from '@/components/music/LyricsPanel'
import { QueuePanel } from '@/components/music/QueuePanel'
import { ParticipantList } from '@/components/room/ParticipantList'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'

const triggerClass =
  'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[state=active]:bg-white/10 data-[state=active]:text-foreground'

const contentClass =
  'p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-5 data-[state=active]:motion-safe:animate-in data-[state=active]:motion-safe:fade-in data-[state=active]:motion-safe:duration-300'

function Count({ children }) {
  return (
    <span className="rounded-full bg-white/10 px-1.5 text-xs text-muted-foreground tabular-nums">
      {children}
    </span>
  )
}

/**
 * The queue, the lyrics and the people in the room, one at a time. They sit beside the player,
 * not around it: switching between them never touches the music.
 */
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

export function MusicPanels({ room, user, controller, permissions }) {
  return (
    <Tabs.Root defaultValue="queue" className="rounded-3xl border bg-card">
      <Tabs.List
        aria-label="Queue, lyrics and people"
        className="flex gap-1 overflow-x-auto border-b p-2"
      >
        <Tabs.Trigger value="queue" className={triggerClass}>
          <ListMusic className="size-4" aria-hidden />
          Queue
          <Count>{controller.queue.length}</Count>
        </Tabs.Trigger>
        <Tabs.Trigger value="lyrics" className={triggerClass}>
          <MicVocal className="size-4" aria-hidden />
          Lyrics
        </Tabs.Trigger>
        <Tabs.Trigger value="people" className={triggerClass}>
          <Users className="size-4" aria-hidden />
          People
          <Count>{room.participants.length}</Count>
        </Tabs.Trigger>
      </Tabs.List>

      <Tabs.Content value="queue" className={contentClass}>
        <QueuePanel
          code={room.code}
          queue={controller.queue}
          currentTrackId={controller.track?.id ?? null}
          permissions={permissions}
          onSelect={controller.actions.select}
        />
      </Tabs.Content>
      <Tabs.Content value="lyrics" className={contentClass}>
        <LyricsPanel code={room.code} track={controller.track} />
      </Tabs.Content>
      <Tabs.Content value="people" className={contentClass}>
        <People room={room} user={user} />
      </Tabs.Content>
    </Tabs.Root>
  )
}
