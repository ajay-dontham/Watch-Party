import { ROOM_TYPE } from '@/constants/rooms'

/*
 * The two room experiences and how the app talks about each. Everything that differs between a
 * video room and a music room only in its words lives here, so the shared pages (create, join,
 * entering, leaving, ended) stay one implementation.
 */
export const ROOM_EXPERIENCES = {
  [ROOM_TYPE.video]: {
    type: ROOM_TYPE.video,
    /** The card on the home page */
    partyLabel: 'Video Party',
    roomLabel: 'Video Room',
    /** In sentences: "The host ended the watch party." */
    party: 'watch party',
    /** What playback controls: "Who can control the video?" */
    subject: 'video',
    entering: 'Entering Video Room…',
    create: 'Create a watch party',
    join: 'Join a watch party',
  },
  [ROOM_TYPE.music]: {
    type: ROOM_TYPE.music,
    partyLabel: 'Music Party',
    roomLabel: 'Music Room',
    party: 'music party',
    subject: 'music',
    entering: 'Entering Music Room…',
    create: 'Create a music party',
    join: 'Join a music party',
  },
}

/** The experience of a room type; a room without a type (an older backend) is a video room. */
export function experienceOf(type) {
  return ROOM_EXPERIENCES[type] ?? ROOM_EXPERIENCES[ROOM_TYPE.video]
}

/** A room's type, treating rooms without one as video rooms. */
export function roomTypeOf(room) {
  return room?.type === ROOM_TYPE.music ? ROOM_TYPE.music : ROOM_TYPE.video
}

/**
 * The room's real type when the backend refused to open it as the other type
 * (409 ROOM_TYPE_MISMATCH), otherwise null.
 */
export function mismatchedRoomType(error) {
  if (error?.status !== 409 || error.data?.code !== 'ROOM_TYPE_MISMATCH') {
    return null
  }
  return ROOM_EXPERIENCES[error.data.roomType] ? error.data.roomType : null
}
