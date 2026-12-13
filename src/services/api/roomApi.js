import { UPLOAD_CHUNK_THRESHOLD_BYTES } from '@/constants/video'
import { uploadInChunks } from '@/services/api/chunkedUpload'
import { api } from '@/services/api/client'

/*
 * Rooms, as the backend returns them:
 * {
 *   code, name, type: 'VIDEO' | 'MUSIC', hostId, hostName, createdAt,
 *   playbackControl: 'EVERYONE' | 'HOST_ONLY',
 *   maxParticipants,
 *   participants: [{ id, displayName, guest, joinedAt, online }],   // online: connected right now
 *   hostOnline, hostGraceDeadline?,   // while the host is away: when the room closes (server time)
 *   playback: { source?, playing, positionMs, playbackRate, updatedAt, version, serverTime }
 *     source: { type: 'DIRECT_URL' | 'YOUTUBE' | 'UPLOAD', url, videoId?, title? }
 *     (video rooms only)
 *   serverTime   the server's clock at the response (epoch ms)
 * }
 * A room without `type` (from a backend older than music rooms) is a video room.
 */

const roomUrl = (code) => `/api/rooms/${encodeURIComponent(code)}`

export const roomApi = {
  /** Creates a room of the given type ('VIDEO' or 'MUSIC'); the caller becomes its host and first participant. */
  /** `queueControl`: for a music room, who may add songs (EVERYONE or HOST_ONLY). */
  async create({ name, playbackControl, type, queueControl }) {
    const { data } = await api.post('/api/rooms', { name, playbackControl, type, queueControl })
    return data
  },

  /**
   * Joins a room. Joining a room you are already in changes nothing, so this is safe to repeat.
   * With a `type`, a room of the other type is refused (409, `data.code` 'ROOM_TYPE_MISMATCH' and
   * `data.roomType` its real type) without joining it.
   */
  async join(code, { type } = {}) {
    const { data } = await api.post(`${roomUrl(code)}/join`, undefined, {
      params: type ? { type } : undefined,
    })
    return data
  },

  /** The room's current details. Only its participants may read them (403 otherwise). */
  /**
   * What a code opens, without joining it (no sign-in needed):
   * { code, name, type, hostName, participantCount, maxParticipants,
   *   nowPlaying: { title, artist?, artworkUrl?, provider? } | null }
   */
  async preview(code, { signal } = {}) {
    const { data } = await api.get(`${roomUrl(code)}/preview`, { signal, skipAuth: true })
    return data
  },

  async get(code, { signal } = {}) {
    const { data } = await api.get(roomUrl(code), { signal })
    return data
  },

  /** Leaves a room. When the host leaves, the room closes for everyone. */
  async leave(code) {
    await api.post(`${roomUrl(code)}/leave`)
  },

  /** Sets the room's video from a link: a direct video URL or a YouTube link (the backend tells them apart). Returns the room's new playback state, which is also broadcast to the room. */
  async setVideo(code, { url, title }) {
    const { data } = await api.put(`${roomUrl(code)}/video`, { url, title })
    return data
  },

  /**
   * Uploads a video file and makes it the room's video. Returns the new playback state.
   * `onProgress({ loaded, total })` follows the bytes as they leave; `signal` cancels the upload.
   *
   * Small files go as one request; bigger ones in chunks (see chunkedUpload.js), which survive a
   * dropped connection and can be resumed.
   */
  async uploadVideo(code, file, { title, signal, onProgress } = {}) {
    if (file && file.size > UPLOAD_CHUNK_THRESHOLD_BYTES) {
      return uploadInChunks({ code, file, title, signal, onProgress })
    }
    const form = new FormData()
    form.append('file', file)
    if (title) {
      form.append('title', title)
    }
    const { data } = await api.post(`${roomUrl(code)}/video/upload`, form, {
      signal,
      timeout: 0, // a large upload takes as long as it takes
      onUploadProgress: ({ loaded, total }) => {
        if (total) {
          onProgress?.({ loaded, total })
        }
      },
    })
    return data
  },
}
