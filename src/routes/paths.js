import { ROOM_TYPE } from '@/constants/rooms'

// Every URL of the app in one place, so links and routes cannot drift apart.

export const PATHS = {
  home: '/',
  login: '/login',
  register: '/register',
  guest: '/guest',
  createRoom: '/rooms/new',
  joinRoom: '/join',
  /** A video room (a watch party). Addresses from before music rooms existed are of this kind. */
  room: '/rooms/:code',
  /** A music room (a music party). */
  musicRoom: '/music/:code',
}

/** A video room's address. */
export function roomPath(code) {
  return PATHS.room.replace(':code', code)
}

export function musicRoomPath(code) {
  return PATHS.musicRoom.replace(':code', code)
}

/** The address of a room of the given type (a room without a type is a video room). */
export function roomPathFor(type, code) {
  return type === ROOM_TYPE.music ? musicRoomPath(code) : roomPath(code)
}

// How a room type is written in a query string: ?type=music
const TYPE_PARAMS = { [ROOM_TYPE.video]: 'video', [ROOM_TYPE.music]: 'music' }

/** The room type named by a `?type=` value, or null for anything else. */
export function roomTypeFromParam(value) {
  const entry = Object.entries(TYPE_PARAMS).find(([, param]) => param === value?.toLowerCase())
  return entry ? entry[0] : null
}

/** Where to create a room of this type. A video room is the default, so it needs no parameter. */
export function createRoomPath(type) {
  return type === ROOM_TYPE.music ? `${PATHS.createRoom}?type=music` : PATHS.createRoom
}

/** Where to join a room of this type; without a type, the code decides which kind of room opens. */
export function joinRoomPath(type) {
  return TYPE_PARAMS[type] ? `${PATHS.joinRoom}?type=${TYPE_PARAMS[type]}` : PATHS.joinRoom
}

/** Sections of the home page that the navigation links to. */
export const HOME_SECTIONS = {
  features: 'features',
  howItWorks: 'how-it-works',
}

export function homeSectionPath(sectionId) {
  return { pathname: PATHS.home, hash: `#${sectionId}` }
}
