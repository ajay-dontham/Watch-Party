/*
 * Room events, as the backend broadcasts them on /topic/rooms/{code} (see RoomEvent.java):
 *   { type: 'PARTICIPANT_JOINED',  roomCode, timestamp, participant: { id, displayName, guest, joinedAt } }
 *   { type: 'PARTICIPANT_LEFT',    roomCode, timestamp, participantId }
 *   { type: 'PARTICIPANT_ONLINE',  roomCode, timestamp, participantId }
 *   { type: 'PARTICIPANT_OFFLINE', roomCode, timestamp, participantId }
 *   { type: 'HOST_OFFLINE',        roomCode, timestamp, hostGraceDeadline }
 *   { type: 'HOST_ONLINE',         roomCode, timestamp }
 *   { type: 'ROOM_CLOSED',         roomCode, timestamp, reason: 'HOST_LEFT' | 'HOST_TIMEOUT' }
 *
 * "Online" means connected to the room right now. PARTICIPANT_LEFT also comes when someone who
 * stayed offline too long is removed from the room.
 */
export const ROOM_EVENT = {
  participantJoined: 'PARTICIPANT_JOINED',
  participantLeft: 'PARTICIPANT_LEFT',
  participantOnline: 'PARTICIPANT_ONLINE',
  participantOffline: 'PARTICIPANT_OFFLINE',
  hostOffline: 'HOST_OFFLINE',
  hostOnline: 'HOST_ONLINE',
  roomClosed: 'ROOM_CLOSED',
}

export const roomTopic = (code) => `/topic/rooms/${code}`

/** Events that change the list of participants: see applyParticipantEvent. */
export const isParticipantEvent = (event) =>
  [
    ROOM_EVENT.participantJoined,
    ROOM_EVENT.participantLeft,
    ROOM_EVENT.participantOnline,
    ROOM_EVENT.participantOffline,
  ].includes(event.type)

/**
 * The room after a participant event. Pure: returns a new room, or the same one when nothing
 * changes (an event that arrives twice, or one already reflected in the room, is harmless).
 */
export function applyParticipantEvent(room, event) {
  if (!room) {
    return room
  }

  if (event.type === ROOM_EVENT.participantJoined && event.participant) {
    const alreadyIn = room.participants.some(({ id }) => id === event.participant.id)
    return alreadyIn ? room : { ...room, participants: [...room.participants, event.participant] }
  }

  if (event.type === ROOM_EVENT.participantLeft) {
    const remaining = room.participants.filter(({ id }) => id !== event.participantId)
    return remaining.length === room.participants.length
      ? room
      : { ...room, participants: remaining }
  }

  if (event.type === ROOM_EVENT.participantOnline || event.type === ROOM_EVENT.participantOffline) {
    const online = event.type === ROOM_EVENT.participantOnline
    const changes = room.participants.some(
      (participant) => participant.id === event.participantId && participant.online !== online,
    )
    return changes
      ? {
          ...room,
          participants: room.participants.map((participant) =>
            participant.id === event.participantId ? { ...participant, online } : participant,
          ),
        }
      : room
  }

  return room
}

/**
 * How long the host has to come back, in milliseconds, taken from the event's own two timestamps.
 * Using their difference instead of comparing the deadline with this device's clock means a wrong
 * clock on the viewer's device cannot skew the countdown.
 */
export function hostGraceMs(event) {
  const grace = Date.parse(event.hostGraceDeadline) - Date.parse(event.timestamp)
  return Number.isFinite(grace) ? Math.max(grace, 0) : 0
}

/**
 * Whether the host is away according to the room's details (as fetched just now), and until
 * when: null, or { closesAt } in this device's time. This is what tells someone who joins or
 * reconnects while the host is already away; nobody sends them the event again.
 *
 * The deadline is the server's time, so it is measured against the server's clock at that same
 * response (`serverTime`; older backends only sent `playback.serverTime`), not against this device's.
 */
export function hostAwayFromRoom(room, receivedAt = Date.now()) {
  if (!room || room.hostOnline !== false || !room.hostGraceDeadline) {
    return null
  }
  const deadline = Date.parse(room.hostGraceDeadline)
  const serverNow = room.serverTime ?? room.playback?.serverTime
  const remaining = Number.isFinite(serverNow) ? deadline - serverNow : deadline - receivedAt
  return { closesAt: receivedAt + (Number.isFinite(remaining) ? Math.max(remaining, 0) : 0) }
}
