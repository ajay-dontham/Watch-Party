import { useQuery } from '@tanstack/react-query'
import { roomApi } from '@/services/api/roomApi'
import { normalizeRoomCode } from '@/utils/roomCode'

/**
 * The room code in an address someone is on their way to (`?next=` of a sign-in page), if any:
 * /rooms/7A4GLQ, /music/7A4GLQ or /join?code=7A4GLQ.
 */
export function roomCodeIn(path) {
  if (!path) {
    return null
  }
  const [pathname, query = ''] = path.split('?')
  const room = pathname.match(/^\/(?:rooms|music)\/([^/]+)$/)
  if (room) {
    return normalizeRoomCode(decodeURIComponent(room[1]))
  }
  if (pathname === '/join') {
    return normalizeRoomCode(new URLSearchParams(query).get('code') ?? '')
  }
  return null
}

/**
 * What a room code opens, before joining: its name, kind, host, how many are in it and what it is
 * playing (see roomApi.preview). Null while unknown, and for a code that opens nothing: the page
 * then simply does without it.
 */
export function useRoomPreview(code) {
  const query = useQuery({
    queryKey: ['room-preview', code],
    queryFn: ({ signal }) => roomApi.preview(code, { signal }),
    enabled: Boolean(code),
    retry: false,
    staleTime: 30_000,
  })
  return query.data ?? null
}
