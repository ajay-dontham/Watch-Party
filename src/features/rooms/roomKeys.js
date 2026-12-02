/*
 * Where rooms live in the TanStack Query cache, two keys per room:
 *   ['room', code, 'entry']  the answer of joining the room: asked for when the room page opens
 *   ['room', code]           the room's current details: kept up to date by live events
 */
export const roomKeys = {
  all: (code) => ['room', code],
  entry: (code) => ['room', code, 'entry'],
}
