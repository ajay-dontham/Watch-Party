import { ROOM_CODE_LENGTH } from '@/constants/rooms'

const ROOM_CODE = new RegExp(`^[A-Z0-9]{${ROOM_CODE_LENGTH}}$`)

/**
 * A room code as typed, pasted or taken from a URL, in its canonical form (upper case, no spaces).
 * Returns null when it cannot be a room code.
 */
export function normalizeRoomCode(value) {
  const code = String(value ?? '')
    .replace(/\s+/g, '')
    .toUpperCase()
  return ROOM_CODE.test(code) ? code : null
}
