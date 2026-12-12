/** Room codes are 6 letters or digits; the backend accepts any letter case. */
export const ROOM_CODE_LENGTH = 6

/** What a room is for (see RoomType.java). Rooms from before room types existed are video rooms. */
export const ROOM_TYPE = {
  video: 'VIDEO',
  music: 'MUSIC',
}

export const PLAYBACK_CONTROL = {
  everyone: 'EVERYONE',
  hostOnly: 'HOST_ONLY',
}
