import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { ROOM_TYPE } from '@/constants/rooms'
import { isNewerMusic } from '@/features/music/musicCache'
import { roomTypeOf } from '@/features/rooms/experiences'
import { roomKeys } from '@/features/rooms/roomKeys'
import { PATHS, roomPathFor } from '@/routes/paths'
import { roomApi } from '@/services/api/roomApi'

// A room joined or created this recently does not need to be entered again by the page it opens
const JUST_ENTERED_MS = 10_000

/** Puts a room the backend just returned into the cache, so the room page opens without a second request. */
function rememberRoom(queryClient, room) {
  queryClient.setQueryData(roomKeys.entry(room.code, roomTypeOf(room)), room)
  queryClient.setQueryData(roomKeys.all(room.code), room)
}

/** Creates a room (a video room or a music room) and opens it. */
export function useCreateRoom() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  return useMutation({
    // Who may add songs is a music room's setting only
    mutationFn: ({ name, playbackControl, type, queueControl }) =>
      roomApi.create({
        name,
        playbackControl,
        type,
        ...(type === ROOM_TYPE.music ? { queueControl } : {}),
      }),
    onSuccess: (room) => {
      rememberRoom(queryClient, room)
      navigate(roomPathFor(roomTypeOf(room), room.code))
    },
  })
}

/**
 * Joins a room by its code and opens it, at the address of its type.
 * With a `type`, a room of the other type is refused (see mismatchedRoomType) without joining it.
 */
export function useJoinRoom() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  return useMutation({
    mutationFn: ({ code, type }) => roomApi.join(code, { type }),
    onSuccess: (room) => {
      rememberRoom(queryClient, room)
      navigate(roomPathFor(roomTypeOf(room), room.code))
    },
  })
}

/**
 * The room behind a room page. Opening the page means joining the room (repeating that is harmless),
 * which is what makes an invite link work for someone who has not joined yet. `type` is the kind
 * of room the page shows: a room of the other kind is not joined (see mismatchedRoomType).
 *
 * Returns { room, hasEntered, isLoading, error }. `error.status` tells the cases apart:
 * 404 no such room or it has closed, 409 the room is full (or of the other type), 403 no longer a
 * participant.
 *
 * After entering, the room is kept up to date by live events (see useRoomConnection), which also
 * asks for the details again whenever the connection is (re)established.
 */
export function useRoom(code, { type }) {
  const queryClient = useQueryClient()

  const entry = useQuery({
    queryKey: roomKeys.entry(code, type),
    queryFn: async () => {
      const room = await roomApi.join(code, { type })
      queryClient.setQueryData(roomKeys.all(code), room)
      return room
    },
    enabled: Boolean(code),
    retry: false,
    // Join once per visit: never again while the page stays open (that could undo a "leave")...
    staleTime: Infinity,
    // ...but every time the page opens, unless the room was only just joined or created
    refetchOnMount: ({ state }) =>
      state.isInvalidated || Date.now() - state.dataUpdatedAt > JUST_ENTERED_MS ? 'always' : false,
  })

  const details = useQuery({
    queryKey: roomKeys.all(code),
    queryFn: async ({ signal }) => {
      const fresh = await roomApi.get(code, { signal })
      // A music room's live messages may have brought newer music while this was on its way
      const cached = queryClient.getQueryData(roomKeys.all(code))?.music
      return cached && fresh.music && isNewerMusic(fresh.music, cached)
        ? { ...fresh, music: cached }
        : fresh
    },
    enabled: entry.isSuccess,
    staleTime: Infinity, // changes arrive as events; the connection decides when to ask again
    retry: (failureCount, error) => failureCount < 2 && (error.status === 0 || error.status >= 500),
  })

  const room = details.data ?? entry.data
  const error = entry.error ?? details.error ?? null
  return {
    room,
    hasEntered: entry.isSuccess,
    isLoading: Boolean(code) && entry.isPending,
    // With the room on screen, a refresh that failed (no connection, trouble on the server) is
    // not worth tearing the room down for: the next reconnection asks again. That the room is
    // gone (404), or that this viewer is no longer in it (403), is.
    error: room && error && error.status !== 403 && error.status !== 404 ? null : error,
  }
}

/** Leaves the room and returns to the home page. */
export function useLeaveRoom(code) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  return useMutation({
    mutationFn: async () => {
      try {
        await roomApi.leave(code)
      } catch (error) {
        // The room is already gone: there is nothing left to leave
        if (error.status !== 404) {
          throw error
        }
      }
    },
    onSuccess: () => {
      // Mark what is cached as outdated without refetching it: refetching would join the room
      // again. Coming back to this room later then enters it afresh.
      queryClient.invalidateQueries({ queryKey: roomKeys.all(code), refetchType: 'none' })
      navigate(PATHS.home)
    },
  })
}
