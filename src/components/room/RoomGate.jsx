import { DoorClosed, SearchX, Users } from 'lucide-react'
import { Link, Navigate, useParams } from 'react-router'
import { useShallow } from 'zustand/react/shallow'
import { MessagePage } from '@/components/common/MessagePage'
import { PageSpinner } from '@/components/common/PageSpinner'
import { RoomEntryOverlay } from '@/components/room/RoomEntryOverlay'
import { Button } from '@/components/ui/button'
import { ROOM_TYPE } from '@/constants/rooms'
import { useAuth } from '@/features/authentication/hooks'
import { experienceOf, mismatchedRoomType, roomTypeOf } from '@/features/rooms/experiences'
import { useLeaveRoom, useRoom } from '@/features/rooms/hooks'
import { useRoomConnection } from '@/features/rooms/useRoomConnection'
import { createRoomPath, PATHS, roomPathFor } from '@/routes/paths'
import { ROOM_ENDED, useRoomStore } from '@/stores/roomStore'
import { normalizeRoomCode } from '@/utils/roomCode'

function NextSteps({ experience }) {
  return (
    <>
      <Button asChild size="lg">
        <Link to={createRoomPath(experience.type)}>{experience.create}</Link>
      </Button>
      <Button asChild variant="outline" size="lg">
        <Link to={PATHS.joinRoom}>Join with a code</Link>
      </Button>
    </>
  )
}

function endedMessage(reason, party) {
  switch (reason) {
    case ROOM_ENDED.hostLeft:
      return `The host ended the ${party}.`
    case ROOM_ENDED.hostTimeout:
      return 'The host was disconnected for too long, so the room closed.'
    default:
      return 'The host closed the room, or was away for too long.'
  }
}

/** The room is over for this viewer. */
function RoomEnded({ reason, experience }) {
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
    <MessagePage
      Icon={DoorClosed}
      title={`This ${experience.party} has ended`}
      actions={<NextSteps experience={experience} />}
    >
      {endedMessage(reason, experience.party)}
    </MessagePage>
  )
}

/** The room could not be entered, or its details could not be loaded. */
function RoomUnavailable({ error, hadRoom, experience }) {
  if (error.status === 409) {
    return (
      <MessagePage
        Icon={Users}
        title="This room is full"
        actions={<NextSteps experience={experience} />}
      >
        A {experience.party} holds a limited number of people. Ask the host to tell you when a place
        frees up.
      </MessagePage>
    )
  }
  // It was there a moment ago: it ended while this page was open
  if (hadRoom && error.status === 404) {
    return <RoomEnded reason={ROOM_ENDED.closed} experience={experience} />
  }
  if (hadRoom && error.status === 403) {
    return <RoomEnded reason={ROOM_ENDED.left} experience={experience} />
  }
  if (error.status === 404) {
    return (
      <MessagePage
        Icon={SearchX}
        title="We couldn't find that room"
        actions={<NextSteps experience={experience} />}
      >
        The code may be mistyped, or the {experience.party} may have ended.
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

/**
 * Everything a room page does before and around showing the room, the same for video rooms and
 * music rooms: entering the room from its address (an invite link joins it), the transition in,
 * the live connection, and what to show when the room is full, gone, ended or left.
 *
 * `type` is the kind of room this page shows. A room of the other kind is not joined here: the
 * viewer is sent to its own address instead, so a music room never opens as a video room.
 *
 * `children({ room, user, isHost, connection, hostAway, leaveRoom, experience })` renders the room.
 */
export function RoomGate({ type, children }) {
  const params = useParams()
  const code = normalizeRoomCode(params.code)
  const experience = experienceOf(type)
  const { user } = useAuth()
  const { room, hasEntered, isLoading, error } = useRoom(code, { type })
  const leaveRoom = useLeaveRoom(code)
  const { connection, hostAway, ended } = useRoomStore(
    useShallow((state) => ({
      connection: state.connection,
      hostAway: state.hostAway,
      ended: state.ended,
    })),
  )
  // Opened at the other type's address: the backend refused, or (from a cache) the room says so
  const otherType =
    mismatchedRoomType(error) ?? (room && roomTypeOf(room) !== type ? roomTypeOf(room) : null)

  // Live for as long as this page shows the room. For the host, this is what keeps the room open.
  useRoomConnection(code, { enabled: hasEntered && !otherType, music: type === ROOM_TYPE.music })

  if (!code) {
    return <RoomUnavailable error={NOT_A_ROOM_CODE} hadRoom={false} experience={experience} />
  }
  if (otherType) {
    return <Navigate to={roomPathFor(otherType, code)} replace />
  }

  let content
  if (isLoading) {
    content = null // the entry transition is on screen
  } else if (leaveRoom.isPending || leaveRoom.isSuccess) {
    // On the way out: do not flash "the party has ended" at the person who is ending or leaving it
    content = <PageSpinner label="Leaving the room…" />
  } else if (ended) {
    content = <RoomEnded reason={ended} experience={experience} />
  } else if (error) {
    content = <RoomUnavailable error={error} hadRoom={Boolean(room)} experience={experience} />
  } else {
    content = (
      <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500">
        {children({
          room,
          user,
          isHost: room.hostId === user.id,
          connection,
          hostAway,
          leaveRoom,
          experience,
        })}
      </div>
    )
  }

  return (
    <>
      <RoomEntryOverlay key={code} type={type} ready={!isLoading} />
      {content}
    </>
  )
}
