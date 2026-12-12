import { useQuery } from '@tanstack/react-query'
import { canPlay } from '@/services/music/createMusicPlayer'
import { resolveTrackSource } from '@/services/music/musicSources'
import { musicApi } from '@/services/api/musicApi'
import { PLAYER_STATUS } from '@/services/video/playerState'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'

/*
 * Lyrics for the song that is playing, as the lyrics panel shows them:
 *
 *   { status: 'idle' }                                  no song
 *   { status: 'loading' }
 *   { status: 'synced', lines: [{ timeMs, text }], source }   timed: each line knows when it is sung
 *   { status: 'plain', text, source }                   the words only, not timed: never highlighted
 *   { status: 'instrumental', source }                  the song has no words
 *   { status: 'unavailable' }                           nothing found for this song
 *   { status: 'error' }                                 could not be looked up just now: try again
 *
 * The backend looks them up (from LRCLIB) and keeps them; see API.md, section 2d.
 */
export const LYRICS_STATUS = {
  idle: 'idle',
  loading: 'loading',
  synced: 'synced',
  plain: 'plain',
  instrumental: 'instrumental',
  unavailable: 'unavailable',
  error: 'error',
}

/**
 * The line being sung at `positionMs`: the last line that has started. -1 before the first line.
 * `lines` are in time order.
 */
export function activeLineIndex(lines, positionMs) {
  let low = 0
  let high = lines.length - 1
  let found = -1
  while (low <= high) {
    const middle = (low + high) >> 1
    if (lines[middle].timeMs <= positionMs) {
      found = middle
      low = middle + 1
    } else {
      high = middle - 1
    }
  }
  return found
}

/** The backend's answer, as the panel shows it. */
export function lyricsFromResponse(response) {
  // The song gave only its title (a Spotify link): the lyrics are this artist's song of that title
  const matched = response?.matchedArtist ? { matchedArtist: response.matchedArtist } : {}
  switch (response?.status) {
    case 'SYNCED':
      return response.lines?.length
        ? {
            status: LYRICS_STATUS.synced,
            lines: response.lines,
            source: response.source,
            ...matched,
          }
        : { status: LYRICS_STATUS.unavailable }
    case 'PLAIN':
      return {
        status: LYRICS_STATUS.plain,
        text: response.plain ?? '',
        source: response.source,
        ...matched,
      }
    case 'INSTRUMENTAL':
      return { status: LYRICS_STATUS.instrumental, source: response.source, ...matched }
    case 'NOT_FOUND':
      return { status: LYRICS_STATUS.unavailable }
    default:
      return { status: LYRICS_STATUS.error }
  }
}

export const lyricsKey = (code, trackId, search) => [
  'lyrics',
  code,
  trackId,
  search?.title ?? null,
  search?.artist ?? null,
]

/**
 * Longest a Spotify song lasts when its player only has the preview: listeners not signed in to
 * Spotify Premium in this browser hear a 30-second preview (29.7 s, measured).
 */
export const SPOTIFY_PREVIEW_MAX_S = 35

/**
 * Whether timed lyrics may follow `track`'s player. Not while Spotify plays a preview: it is 30
 * seconds of the song, not necessarily its start, so its position is not the song's. Only once
 * Spotify's player says it has the whole song (until then, the words alone).
 */
export function useLyricsFollowAlong(track) {
  const source = track ? resolveTrackSource(track) : null
  const spotify = track?.source?.provider === 'SPOTIFY'
  return useMusicPlayerStore((state) => {
    if (!spotify) {
      return true
    }
    const { duration } = state.player
    return (
      state.playerKey === source?.key &&
      Number.isFinite(duration) &&
      duration > SPOTIFY_PREVIEW_MAX_S
    )
  })
}

/**
 * The lyrics of `track`, the room's current song, looked up when they are first shown.
 *
 * The song's length helps find lyrics timed for this very recording: an upload knows it, and for
 * other songs the player measures it, so the lookup waits for the player to be ready (not for
 * Spotify's, which may only know a 30-second preview's length).
 *
 * `search`: { title, artist } to look the song up by another name, or null.
 * Returns the lyrics (see above) and `retry()`.
 */
export function useLyrics(code, track, search = null) {
  const source = track ? resolveTrackSource(track) : null
  // This song's own player: right after a change of song the store still holds the last one's
  const playerReady = useMusicPlayerStore(
    (state) =>
      source !== null &&
      state.playerKey === source.key &&
      state.player.status !== PLAYER_STATUS.loading,
  )
  const provider = track?.source?.provider
  const lengthKnown =
    Boolean(track?.durationMs) ||
    provider === 'SPOTIFY' ||
    playerReady ||
    // A song this app cannot play has no player to wait for
    (source ? !canPlay(source) : false)

  const query = useQuery({
    queryKey: lyricsKey(code, track?.id, search),
    queryFn: ({ signal }) => {
      const { player, playerKey } = useMusicPlayerStore.getState()
      const { duration } = player
      const measured =
        !track.durationMs &&
        provider !== 'SPOTIFY' &&
        playerKey === source.key &&
        Number.isFinite(duration) &&
        duration > 0
          ? Math.round(duration * 1000)
          : undefined
      return musicApi.lyrics(code, track.id, {
        durationMs: measured,
        title: search?.title || undefined,
        artist: search?.artist || undefined,
        signal,
      })
    },
    enabled: Boolean(code && track) && lengthKnown,
    // A song's lyrics do not change while the room listens to it
    staleTime: Infinity,
    retry: 1,
  })

  let lyrics
  if (!track) {
    lyrics = { status: LYRICS_STATUS.idle }
  } else if (query.isError) {
    lyrics = { status: LYRICS_STATUS.error }
  } else if (!query.data) {
    lyrics = { status: LYRICS_STATUS.loading }
  } else {
    lyrics = lyricsFromResponse(query.data)
  }
  return { ...lyrics, retry: () => query.refetch() }
}
