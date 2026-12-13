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
    // The video's light spills past the player: clipped at the screen's sides, never scrolled to.
    // `isolate`: the light (z-index -10) lies behind everything on the page, never over the words
    <div className="isolate overflow-x-clip">
      <div
        className="mx-auto grid max-w-7xl gap-10 px-4 py-6 sm:px-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:py-10 xl:gap-14"
        // The picture brings the colour; the controls stay cream
        style={{ '--room-accent': 'var(--foreground)' }}
      >
        <PageTitle>{room.name}</PageTitle>
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-[0.2em] text-brand uppercase">
            {experience.roomLabel}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">
              {room.name}
            </h1>
            <ConnectionIndicator connection={connection} />
          </div>
          <p className="mt-1.5 text-muted-foreground">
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

          <div className="mt-8">
            <RoomVideo
              code={room.code}
              playback={room.playback}
              canControl={isHost || room.playbackControl === PLAYBACK_CONTROL.everyone}
              connected={connection === SOCKET_STATUS.connected}
            />
          </div>
        </div>

        {/* min-w-0: lets the column shrink to the screen even when a name inside it is very long */}
        <aside className="min-w-0 space-y-4 lg:pt-24">
          <ChatPanel code={room.code} hostId={room.hostId} currentUserId={user.id} />

          <ParticipantList
            participants={room.participants}
            hostId={room.hostId}
            currentUserId={user.id}
            maxParticipants={room.maxParticipants}
          />

          <section aria-label="Invite friends" className="rounded-3xl border bg-white/[0.04] p-5">
            <RoomInvite code={room.code} path={roomPath(room.code)} party={experience.party} />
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

export function RoomPage() {
  return <RoomGate type={ROOM_TYPE.video}>{(props) => <VideoRoom {...props} />}</RoomGate>
}
