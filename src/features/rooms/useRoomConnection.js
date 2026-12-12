import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { getFreshAccessToken, refreshSession } from '@/features/authentication/session'
import { applyMusicPlayback, applyMusicState, musicTopic } from '@/features/music/musicCache'
import { musicStateDestination } from '@/features/music/musicSync'
import { applyPlaybackState, playbackTopic } from '@/features/playback/playbackCache'
import {
  applyParticipantEvent,
  hostAwayFromRoom,
  hostGraceMs,
  isParticipantEvent,
  ROOM_EVENT,
  roomTopic,
} from '@/features/rooms/roomEvents'
import { roomKeys } from '@/features/rooms/roomKeys'
import { createClockSync } from '@/services/websocket/clockSync'
import { createRoomSocket, SOCKET_END } from '@/services/websocket/roomSocket'
import { ROOM_ENDED, useRoomStore } from '@/stores/roomStore'

const ENDED_BY_SOCKET = {
  [SOCKET_END.roomClosed]: ROOM_ENDED.closed,
  [SOCKET_END.left]: ROOM_ENDED.left,
  // Signed out: the route guard takes over, there is nothing to show here
}

const ENDED_BY_EVENT = {
  HOST_LEFT: ROOM_ENDED.hostLeft,
  HOST_TIMEOUT: ROOM_ENDED.hostTimeout,
}

/**
 * Keeps a live connection to the room for as long as the calling page is open and `enabled`
 * (the viewer has joined). For the host, this connection is what keeps the room alive.
 * `music`: a music room, whose music state is also asked for over the connection itself, on
 * every (re)connection: the quickest way back in step.
 *
 * Room events update the room in the query cache and the live state in `useRoomStore`, which
 * also holds the connection itself and the measured clock offset for other features to use.
 */
export function useRoomConnection(code, { enabled, music = false }) {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!enabled) {
      return undefined
    }
    const live = useRoomStore.getState()
    live.reset()

    const details = { queryKey: roomKeys.all(code), exact: true }
    // Asks the backend for the room as it is now. A request that is already on its way is
    // cancelled first, so an older answer can never arrive after a newer one.
    //
    // The answer also says whether the host is away. That is taken from it unless an event about
    // the host arrived while the request was on its way: the event is the newer of the two.
    let hostEvents = 0
    const catchUp = async () => {
      const seenBefore = hostEvents
      await queryClient.invalidateQueries(details)
      if (seenBefore === hostEvents) {
        useRoomStore
          .getState()
          .setHostAway(hostAwayFromRoom(queryClient.getQueryData(details.queryKey)))
      }
    }

    const socket = createRoomSocket({
      code,
      getAccessToken: getFreshAccessToken,
      renewAccessToken: refreshSession,
      onStatusChange: live.setConnection,
      onConnected: () => {
        // Everything that happened while not connected: joins and leaves, who is away (the host
        // included), and playback changes
        catchUp()
        // Server timestamps mean nothing until this device knows how far its clock is off
        clock.sync()
      },
      onEnded: (reason) => {
        if (ENDED_BY_SOCKET[reason]) {
          live.setEnded(ENDED_BY_SOCKET[reason])
        }
      },
    })

    const clock = createClockSync({ socket, code, onOffset: live.setClockOffset })
    // Playback and chat send and listen on this same connection
    live.setSocket(socket)

    // A catch-up request still on its way may have been answered before a live message
    // happened, and its answer would undo that message: ask again instead
    const catchUpAgainIfBusy = () => {
      if (queryClient.isFetching(details) > 0) {
        catchUp()
      }
    }

    // The video the room watches, and where its playback is
    const stopListeningToPlayback = socket.subscribe(playbackTopic(code), (state) => {
      applyPlaybackState(queryClient, code, state)
      catchUpAgainIfBusy()
    })

    // A music room's queue and playback (nothing arrives here in a video room). The room's details,
    // when they arrive, keep the newer of their music and the cached one (see useRoom), so no
    // second request is needed. A playback that goes with a queue this page does not have means a
    // change to the queue was missed: ask for the room again. A listener's buffering report
    // carries no state, and changes nothing here
    const applyMusicEvent = (event) => {
      if (event?.music) {
        applyMusicState(queryClient, code, event.music)
      } else if (event?.playback && applyMusicPlayback(queryClient, code, event.playback)) {
        catchUp()
      }
    }
    const stopListeningToMusic = socket.subscribe(musicTopic(code), applyMusicEvent)
    // Answered with the state as it is, each time the connection is (re)established
    const stopAskingForMusic = music
      ? socket.subscribe(musicStateDestination(code), applyMusicEvent)
      : () => {}

    const stopListening = socket.subscribe(roomTopic(code), (event) => {
      if (isParticipantEvent(event)) {
        // Joined, left, went offline, came back
        queryClient.setQueryData(details.queryKey, (room) => applyParticipantEvent(room, event))
        catchUpAgainIfBusy()
        return
      }
      switch (event.type) {
        case ROOM_EVENT.hostOffline:
          hostEvents += 1
          live.setHostAway({ closesAt: Date.now() + hostGraceMs(event) })
          break
        case ROOM_EVENT.hostOnline:
          hostEvents += 1
          live.setHostAway(null)
          break
        case ROOM_EVENT.roomClosed:
          live.setEnded(ENDED_BY_EVENT[event.reason] ?? ROOM_ENDED.closed)
          break
        default:
          break
      }
    })

    // Connect on the next tick. React's development mode mounts every component twice;
    // this way the first, immediately discarded mount never opens a connection, which for a
    // host would otherwise look like leaving and coming back.
    const start = setTimeout(() => socket.connect(), 0)

    return () => {
      clearTimeout(start)
      stopListening()
      stopListeningToPlayback()
      stopListeningToMusic()
      stopAskingForMusic()
      clock.stop()
      socket.disconnect()
      useRoomStore.getState().reset()
    }
  }, [code, enabled, music, queryClient])
}
