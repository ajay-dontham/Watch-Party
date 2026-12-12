import { uploadInChunks } from '@/services/api/chunkedUpload'
import { api } from '@/services/api/client'

/*
 * A music room's queue (see the backend's MusicController and API.md, section 2b).
 *   TrackPreview: { provider, url, playable, reason?, title?, artist?, artworkUrl? }
 *   MusicState:   see features/music/musicState.js
 */

const musicUrl = (code) => `/api/rooms/${encodeURIComponent(code)}/music`

export const musicApi = {
  /** What a pasted link is, without adding it. A link the app does not recognise is a 400. */
  async resolve(code, url, { signal } = {}) {
    const { data } = await api.post(`${musicUrl(code)}/resolve`, { url }, { signal })
    return data
  },

  /** Adds the song at the end of the queue. Returns the room's new music, also broadcast to the room. */
  async addToQueue(code, url) {
    const { data } = await api.post(`${musicUrl(code)}/queue`, { url })
    return data
  },

  /**
   * Removes a song from the queue (the host any, others their own). Returns the room's new music,
   * also broadcast to the room. A song that is not in the queue any more is a 404.
   */
  async removeFromQueue(code, trackId) {
    const { data } = await api.delete(`${musicUrl(code)}/queue/${encodeURIComponent(trackId)}`)
    return data
  },

  /**
   * Moves a song to right after another one (`after`: its id), or to the top (`after` null): the
   * host only. Returns the room's music.
   */
  async moveInQueue(code, trackId, after) {
    const { data } = await api.put(
      `${musicUrl(code)}/queue/${encodeURIComponent(trackId)}/position`,
      {
        after,
      },
    )
    return data
  },

  /**
   * The lyrics of a song in the room's queue: { status, lines?, plain?, source? } with status
   * SYNCED, PLAIN, INSTRUMENTAL, NOT_FOUND or UNAVAILABLE (API.md, section 2d). `durationMs`: the
   * length this listener's player measured; `title` and `artist`: to search by another name.
   */
  async lyrics(code, trackId, { durationMs, title, artist, signal } = {}) {
    const { data } = await api.get(`${musicUrl(code)}/lyrics/${encodeURIComponent(trackId)}`, {
      params: { durationMs, title, artist },
      signal,
    })
    return data
  },

  /**
   * Uploads an audio file as it is (in chunks, each with its SHA-256 for the server to check) and
   * adds it to the queue. `details` is what was read from the file: { title, artist, album,
   * durationMs }, any of them missing. Returns the room's new music.
   * `onProgress({ loaded, total })` follows the bytes; `signal` cancels (what arrived is deleted).
   */
  uploadSong(code, file, { details = {}, signal, onProgress } = {}) {
    const { title, ...rest } = details
    return uploadInChunks({
      code,
      file,
      title,
      details: Object.fromEntries(Object.entries(rest).filter(([, value]) => value != null)),
      signal,
      onProgress,
      target: 'music',
      verifyChunks: true,
    })
  },
}
