import { Music } from 'lucide-react'
import { useEffect } from 'react'
import { ChatPanel } from '@/components/chat/ChatPanel'
import { FormError } from '@/components/common/FormFeedback'
import { PageTitle } from '@/components/common/PageTitle'
import { MusicPanels } from '@/components/music/MusicPanels'
import { MusicStage } from '@/components/music/MusicStage'
import { LeaveRoomButton } from '@/components/room/LeaveRoomButton'
import { RoomGate } from '@/components/room/RoomGate'
import { RoomInvite } from '@/components/room/RoomInvite'
import { ConnectionIndicator, RoomNotices } from '@/components/room/RoomStatus'
import { ROOM_TYPE } from '@/constants/rooms'
import { trackHue } from '@/features/music/musicState'
import { musicPermissions, rulesOf } from '@/features/music/permissions'
import { useMusicController } from '@/features/music/useMusicController'
import { musicRoomPath } from '@/routes/paths'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'

/** The room's light when nothing is playing: the music party's fuchsia. */
const RESTING_HUE = 310

/**
 * A music room: the song that is playing with its controls, the queue, lyrics and people beside
 * it, and the chat, invite and leave on the side. The room's light takes the colour of the song.
 */
function MusicRoom({ room, user, isHost, connection, hostAway, leaveRoom, experience }) {
  const controller = useMusicController(room)
  const permissions = musicPermissions(room, user.id)
  const { canControl } = permissions
  const hue = controller.track ? trackHue(controller.track) : RESTING_HUE

  // Nothing of this room's player is left behind once the room is left
  useEffect(() => () => useMusicPlayerStore.getState().reset(), [])

  return (
    <div className="relative" style={{ '--track-hue': hue, transition: '--track-hue 1.2s ease' }}>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-24 h-[28rem] blur-2xl"
        style={{
          background:
            'linear-gradient(to bottom, oklch(0.5 0.2 var(--track-hue) / 0.16), oklch(0.6 0.12 calc(var(--track-hue) + 80) / 0.05), transparent)',
        }}
      />
      <div className="relative mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <PageTitle>{room.name}</PageTitle>
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium tracking-wider text-fuchsia-300 uppercase">
            <Music className="size-3.5" aria-hidden />
            {experience.roomLabel}
          </p>
          <div className="mt-1 flex items-start justify-between gap-4">
            <h1 className="text-2xl font-semibold tracking-tight text-balance">{room.name}</h1>
            <ConnectionIndicator connection={connection} />
          </div>
          <p className="mt-1 text-muted-foreground">
            Hosted by {isHost ? 'you' : room.hostName}. {rulesOf(room)}
          </p>

          <div className="mt-4 empty:hidden">
            <RoomNotices
              connection={connection}
              hostAway={hostAway}
              isHost={isHost}
              party={experience.party}
            />
          </div>

          <div className="mt-5 space-y-6">
            <MusicStage
              code={room.code}
              music={controller.music}
              participants={room.participants}
              userId={user.id}
              controller={controller}
              canControl={canControl}
              canAdd={permissions.canAdd}
            />
            <MusicPanels
              room={room}
              user={user}
              controller={controller}
              permissions={permissions}
            />
          </div>
        </div>

        <aside className="min-w-0 space-y-4">
          <ChatPanel code={room.code} hostId={room.hostId} currentUserId={user.id} />

          <section aria-label="Invite friends" className="rounded-2xl border bg-card p-5">
            <RoomInvite code={room.code} path={musicRoomPath(room.code)} party={experience.party} />
          </section>

          <FormError>{leaveRoom.error?.message}</FormError>
          <LeaveRoomButton
            isHost={isHost}
            onLeave={() => leaveRoom.mutate()}
            pending={leaveRoom.isPending}
            party={experience.party}
          />
        </aside>
      </div>
    </div>
  )
}

export function MusicRoomPage() {
  return <RoomGate type={ROOM_TYPE.music}>{(props) => <MusicRoom {...props} />}</RoomGate>
}
