import { DoorClosed, SearchX, Users } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { useShallow } from 'zustand/react/shallow'
import { ChatPanel } from '@/components/chat/ChatPanel'
import { FormError } from '@/components/common/FormFeedback'
import { MessagePage } from '@/components/common/MessagePage'
import { PageTitle } from '@/components/common/PageTitle'
import { PageSpinner } from '@/components/common/PageSpinner'
import { LeaveRoomButton } from '@/components/room/LeaveRoomButton'
import { ParticipantList } from '@/components/room/ParticipantList'
import { RoomInvite } from '@/components/room/RoomInvite'
import { RoomVideo } from '@/components/room/RoomVideo'
import { ConnectionIndicator, RoomNotices } from '@/components/room/RoomStatus'
import { Button } from '@/components/ui/button'
import { PLAYBACK_CONTROL } from '@/constants/rooms'
import { useAuth } from '@/features/authentication/hooks'
import { useLeaveRoom, useRoom } from '@/features/rooms/hooks'
import { useRoomConnection } from '@/features/rooms/useRoomConnection'
import { PATHS } from '@/routes/paths'
import { SOCKET_STATUS } from '@/services/websocket/roomSocket'
import { ROOM_ENDED, useRoomStore } from '@/stores/roomStore'
import { normalizeRoomCode } from '@/utils/roomCode'

const NEXT_STEPS = (
  <>
    <Button asChild size="lg">
      <Link to={PATHS.createRoom}>Create a watch party</Link>
    </Button>
    <Button asChild variant="outline" size="lg">
      <Link to={PATHS.joinRoom}>Join with a code</Link>
    </Button>
  </>
)

const ENDED_MESSAGES = {
  [ROOM_ENDED.hostLeft]: 'The host ended the watch party.',
  [ROOM_ENDED.hostTimeout]: 'The host was disconnected for too long, so the room closed.',
  [ROOM_ENDED.closed]: 'The host closed the room, or was away for too long.',
}

/** The room is over for this viewer. */
function RoomEnded({ reason }) {
  // The room itself may well be going on: this viewer is just not in it any more
  if (reason === ROOM_ENDED.left) {
    return (
      <MessagePage
        Icon={DoorClosed}
        title="You are no longer in this room"
        actions={
          <>
            {/* Loading the page again joins the room again, if it is still there */}
            <Button size="lg" onClick={() => window.location.reload()}>
              Rejoin the room
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link to={PATHS.home}>Back to home</Link>
            </Button>
          </>
        }
      >
        You left it in another tab, or you were disconnected for too long and your place was given
        up.
      </MessagePage>
    )
  }
  return (
    <MessagePage Icon={DoorClosed} title="This watch party has ended" actions={NEXT_STEPS}>
      {ENDED_MESSAGES[reason]}
    </MessagePage>
  )
}

/** The room could not be entered, or its details could not be loaded. */
function RoomUnavailable({ error, hadRoom }) {
  if (error.status === 409) {
    return (
      <MessagePage Icon={Users} title="This room is full" actions={NEXT_STEPS}>
        A watch party holds a limited number of people. Ask the host to tell you when a place frees
        up.
      </MessagePage>
    )
  }
  // It was there a moment ago: it ended while this page was open
  if (hadRoom && error.status === 404) {
    return <RoomEnded reason={ROOM_ENDED.closed} />
  }
  if (hadRoom && error.status === 403) {
    return <RoomEnded reason={ROOM_ENDED.left} />
  }
  if (error.status === 404) {
    return (
      <MessagePage Icon={SearchX} title="We couldn't find that room" actions={NEXT_STEPS}>
        The code may be mistyped, or the watch party may have ended.
      </MessagePage>
    )
  }
  return (
    <MessagePage
      Icon={SearchX}
      title="We couldn't open this room"
      actions={
        <Button size="lg" onClick={() => window.location.reload()}>
          Try again
        </Button>
      }
    >
      {error.message}
    </MessagePage>
  )
}

const NOT_A_ROOM_CODE = { status: 404 }

export function RoomPage() {
  const params = useParams()
  const code = normalizeRoomCode(params.code)
  const { user } = useAuth()
  const { room, hasEntered, isLoading, error } = useRoom(code)
  const leaveRoom = useLeaveRoom(code)
  const { connection, hostAway, ended } = useRoomStore(
    useShallow((state) => ({
      connection: state.connection,
      hostAway: state.hostAway,
      ended: state.ended,
    })),
  )

  // Live for as long as this page shows the room. For the host, this is what keeps the room open.
  useRoomConnection(code, { enabled: hasEntered })

  if (!code) {
    return <RoomUnavailable error={NOT_A_ROOM_CODE} hadRoom={false} />
  }
  if (isLoading) {
    return <PageSpinner label="Entering the room…" />
  }
  // On the way out: do not flash "the party has ended" at the person who is ending or leaving it
  if (leaveRoom.isPending || leaveRoom.isSuccess) {
    return <PageSpinner label="Leaving the room…" />
  }
  if (ended) {
    return <RoomEnded reason={ended} />
  }
  if (error) {
    return <RoomUnavailable error={error} hadRoom={Boolean(room)} />
  }

  const isHost = room.hostId === user.id
  const controlText =
    room.playbackControl === PLAYBACK_CONTROL.hostOnly
      ? 'Only the host controls the video.'
      : 'Everyone can control the video.'

  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <PageTitle>{room.name}</PageTitle>
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight text-balance">{room.name}</h1>
          <ConnectionIndicator connection={connection} />
        </div>
        <p className="mt-1 text-muted-foreground">
          Hosted by {isHost ? 'you' : room.hostName}. {controlText}
        </p>

        <div className="mt-4 empty:hidden">
          <RoomNotices connection={connection} hostAway={hostAway} isHost={isHost} />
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
          <RoomInvite code={room.code} />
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
        />
      </aside>
    </div>
  )
}
