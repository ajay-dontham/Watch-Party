import { Clapperboard } from 'lucide-react'
import { ChatPanel } from '@/components/chat/ChatPanel'
import { FormError } from '@/components/common/FormFeedback'
import { PageTitle } from '@/components/common/PageTitle'
import { LeaveRoomButton } from '@/components/room/LeaveRoomButton'
import { ParticipantList } from '@/components/room/ParticipantList'
import { RoomGate } from '@/components/room/RoomGate'
import { RoomInvite } from '@/components/room/RoomInvite'
import { RoomVideo } from '@/components/room/RoomVideo'
import { ConnectionIndicator, RoomNotices } from '@/components/room/RoomStatus'
import { PLAYBACK_CONTROL, ROOM_TYPE } from '@/constants/rooms'
import { roomPath } from '@/routes/paths'
import { SOCKET_STATUS } from '@/services/websocket/roomSocket'

/** A video room: the video everyone watches, with chat, invite and the people in the room. */
function VideoRoom({ room, user, isHost, connection, hostAway, leaveRoom, experience }) {
  const controlText =
    room.playbackControl === PLAYBACK_CONTROL.hostOnly
      ? 'Only the host controls the video.'
      : 'Everyone can control the video.'

  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <PageTitle>{room.name}</PageTitle>
      <div className="min-w-0">
        <p className="inline-flex items-center gap-1.5 text-xs font-medium tracking-wider text-brand uppercase">
          <Clapperboard className="size-3.5" aria-hidden />
          {experience.roomLabel}
        </p>
        <div className="mt-1 flex items-start justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight text-balance">{room.name}</h1>
          <ConnectionIndicator connection={connection} />
        </div>
        <p className="mt-1 text-muted-foreground">
          Hosted by {isHost ? 'you' : room.hostName}. {controlText}
        </p>

        <div className="mt-4 empty:hidden">
          <RoomNotices
            connection={connection}
            hostAway={hostAway}
            isHost={isHost}
            party={experience.party}
          />
        </div>

        <div className="mt-5">
          <RoomVideo
            code={room.code}
            playback={room.playback}
            canControl={isHost || room.playbackControl === PLAYBACK_CONTROL.everyone}
            connected={connection === SOCKET_STATUS.connected}
          />
        </div>
      </div>

      {/* min-w-0: lets the column shrink to the screen even when a name inside it is very long */}
      <aside className="min-w-0 space-y-4">
        <ChatPanel code={room.code} hostId={room.hostId} currentUserId={user.id} />

        <section aria-label="Invite friends" className="rounded-2xl border bg-card p-5">
          <RoomInvite code={room.code} path={roomPath(room.code)} party={experience.party} />
        </section>

        <ParticipantList
          participants={room.participants}
          hostId={room.hostId}
          currentUserId={user.id}
          maxParticipants={room.maxParticipants}
        />

        <FormError>{leaveRoom.error?.message}</FormError>
        <LeaveRoomButton
          isHost={isHost}
          onLeave={() => leaveRoom.mutate()}
          pending={leaveRoom.isPending}
          party={experience.party}
        />
      </aside>
    </div>
  )
}

export function RoomPage() {
  return <RoomGate type={ROOM_TYPE.video}>{(props) => <VideoRoom {...props} />}</RoomGate>
}
