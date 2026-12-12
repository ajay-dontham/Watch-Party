import { PLAYBACK_CONTROL } from '@/constants/rooms'

/*
 * Who may do what in a music room, as the backend decides it (Room.java, MusicService.java):
 *
 *   control the music (play, pause, seek, skip, choose)  the host; others if playbackControl is EVERYONE
 *   add songs                                          the host; others if queueControl is EVERYONE
 *   change the order of the queue                      the host
 *   remove a song                                      the host any; others the songs they added,
 *                                                      and the one playing only if they may also
 *                                                      control the music (removing it skips it)
 *
 * A room without queueControl (from before the setting) lets in adding songs whoever controls the
 * music, as it used to. The backend checks every action itself; this only decides what is shown.
 */
export function musicPermissions(room, userId) {
  const isHost = Boolean(room && userId && room.hostId === userId)
  const playbackControl = room?.playbackControl ?? PLAYBACK_CONTROL.everyone
  const queueControl = room?.queueControl ?? playbackControl
  const canControl = isHost || playbackControl === PLAYBACK_CONTROL.everyone
  return {
    isHost,
    canControl,
    canAdd: isHost || queueControl === PLAYBACK_CONTROL.everyone,
    canReorder: isHost,
    /** Whether `track` can be removed by this listener while the room is on `currentTrackId`. */
    canRemove: (track, currentTrackId) =>
      isHost || (track.addedBy === userId && (track.id !== currentTrackId || canControl)),
  }
}

/** The room's rules, said in a sentence for the people in it. */
export function rulesOf(room) {
  const playbackControl = room?.playbackControl ?? PLAYBACK_CONTROL.everyone
  const queueControl = room?.queueControl ?? playbackControl
  const playback =
    playbackControl === PLAYBACK_CONTROL.hostOnly
      ? 'Only the host controls the music.'
      : 'Everyone can control the music.'
  const queue =
    queueControl === PLAYBACK_CONTROL.hostOnly
      ? 'Only the host adds songs.'
      : 'Everyone can add songs.'
  return `${playback} ${queue}`
}
