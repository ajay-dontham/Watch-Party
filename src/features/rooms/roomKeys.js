/*
 * Where rooms live in the TanStack Query cache, two keys per room:
 *   ['room', code, 'entry', type]  the answer of joining the room as a VIDEO or MUSIC room: asked
 *                                  for when the room page opens. Per type, so that a refusal to
 *                                  open it as the wrong type is never mistaken for the right one
 *   ['room', code]                 the room's current details: kept up to date by live events
 */
export const roomKeys = {
  all: (code) => ['room', code],
  entry: (code, type) => ['room', code, 'entry', type],
}
