import { api, isCancelled } from '@/services/api/client'
import { UPLOAD_CHUNK_THRESHOLD_BYTES } from '@/constants/video'

/*
 * Rooms, as the backend returns them:
 * {
 *   code, name, hostId, hostName, createdAt,
 *   playbackControl: 'EVERYONE' | 'HOST_ONLY',
 *   maxParticipants,
 *   participants: [{ id, displayName, guest, joinedAt, online }],   // online: connected right now
 *   hostOnline, hostGraceDeadline?,   // while the host is away: when the room closes (server time)
 *   playback: { source?, playing, positionMs, playbackRate, updatedAt, version, serverTime }
 *     source: { type: 'DIRECT_URL' | 'YOUTUBE' | 'UPLOAD', url, videoId?, title? }
 * }
 */

const roomUrl = (code) => `/api/rooms/${encodeURIComponent(code)}`

/** Videos bigger than this are sent as several chunks (the backend cuts them at its chunk size). */
const CHUNK_THRESHOLD_BYTES = UPLOAD_CHUNK_THRESHOLD_BYTES

/** How many chunks of one upload may be in flight at once. */
const CHUNK_CONCURRENCY = 3
/** Tries per chunk before the upload is given up on (the server ignores a chunk sent twice). */
const CHUNK_RETRIES = 3
const RETRY_DELAY_MS = 500

/** Waits before retrying a chunk that did not get an answer. */
function backoff(attempt) {
  return new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS * attempt))
}

/** Starts a chunked upload and returns its session: what to send, and where to send it. */
async function initUpload(code, { filename, title, size, signal }) {
  const { data } = await api.post(
    `${roomUrl(code)}/video/upload/init`,
    { filename, title: title || undefined, size },
    { signal, timeout: 0 }, // an upload that is still going needs no limit
  )
  return data
}

/** Sends one chunk of a chunked upload. The server assembles the file once the last chunk arrives. */
async function uploadChunk(code, uploadId, index, chunk, signal) {
  const form = new FormData()
  form.append('file', chunk, 'chunk.bin')
  form.append('index', String(index))
  const { data } = await api.post(`${roomUrl(code)}/video/upload/chunks/${uploadId}`, form, {
    signal,
    timeout: 0,
  })
  return data
}

async function uploadStatus(code, uploadId, signal) {
  const { data } = await api.get(`${roomUrl(code)}/video/upload/${encodeURIComponent(uploadId)}`, {
    signal,
    timeout: 0,
  })
  return data
}

function uploadKey(code, file) {
  return `watch-party.upload:${code}:${file?.name ?? ''}:${file?.size ?? 0}:${file?.lastModified ?? 0}`
}

function loadUploadSession(code, file) {
  try {
    const raw = localStorage.getItem(uploadKey(code, file))
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function saveUploadSession(code, file, session) {
  try {
    localStorage.setItem(uploadKey(code, file), JSON.stringify(session))
  } catch {
    // best effort; resume is an optimization
  }
}

function clearUploadSession(code, file) {
  try {
    localStorage.removeItem(uploadKey(code, file))
  } catch {
    // best effort
  }
}

/**
 * Sends the file in chunks, a few at a time, and gives up on a chunk only after retrying it. Because
 * the server keys chunks by their position, a retry (or a chunk that was sent twice) is safe.
 */
async function sendChunk(code, uploadId, index, chunk, signal) {
  let lastError
  for (let attempt = 1; attempt <= CHUNK_RETRIES; attempt += 1) {
    try {
      return await uploadChunk(code, uploadId, index, chunk, signal)
    } catch (error) {
      lastError = error
      if (isCancelled(error) || signal?.aborted) {
        throw error // a cancelled upload is not retried
      }
      const status = error?.response?.status
      if (status && status >= 400 && status < 500) {
        throw error // the chunk itself was refused: retrying will not help
      }
      await backoff(attempt)
    }
  }
  throw lastError
}

/**
 * The chunked path of {@link roomApi.uploadVideo}: for videos bigger than {@link #CHUNK_THRESHOLD_BYTES}.
 * Returns the room's new playback state, as the answer to the last chunk.
 */
async function uploadLarge({ code, file, title, signal, onProgress }) {
  let session = loadUploadSession(code, file)
  let init = null
  let received = new Set()

  if (session?.uploadId) {
    try {
      const status = await uploadStatus(code, session.uploadId, signal)
      if (status && status.size === file.size && status.chunkCount > 0) {
        init = {
          uploadId: status.uploadId,
          chunkSize: status.chunkSize,
          chunkCount: status.chunkCount,
        }
        received = new Set(status.receivedIndexes || [])
      }
    } catch {
      // session expired or not found; start a fresh upload
      clearUploadSession(code, file)
    }
  }

  if (!init) {
    init = await initUpload(code, { filename: file.name, title, size: file.size, signal })
    saveUploadSession(code, file, { uploadId: init.uploadId, filename: file.name, size: file.size })
    received = new Set()
  }

  const { uploadId, chunkSize, chunkCount } = init
  const chunks = Array.from({ length: chunkCount }, (_, index) =>
    file.slice(index * chunkSize, (index + 1) * chunkSize),
  )
  const responses = new Array(chunkCount).fill(null)
  let bytesLoaded = 0
  for (const index of received) {
    bytesLoaded += chunks[index]?.size ?? 0
  }
  const report = () => onProgress?.(file.size ? bytesLoaded / file.size : 0)
  report()

  let nextIndex = 0
  let failed = null
  const workers = Array.from({ length: Math.min(CHUNK_CONCURRENCY, chunkCount) }, async () => {
    while (true) {
      if (failed || signal?.aborted) {
        return
      }
      const index = nextIndex
      nextIndex += 1
      if (index >= chunkCount) {
        return
      }
      if (received.has(index)) {
        continue
      }
      try {
        responses[index] = await sendChunk(code, uploadId, index, chunks[index], signal)
        bytesLoaded += chunks[index].size
        report()
      } catch (error) {
        failed = error
        throw error
      }
    }
  })

  try {
    await Promise.all(workers)
  } catch (error) {
    // If session expired mid-upload, clear saved session so next attempt starts fresh.
    if (error?.status === 404) {
      clearUploadSession(code, file)
    }
    throw error
  }

  // The server finalizes the upload on whichever chunk completed the file (not always the last index).
  const done = responses.find((response) => response?.playback)
  if (done?.playback) {
    clearUploadSession(code, file)
    return done.playback
  }
  throw new Error('The upload did not finish')
}

export const roomApi = {
  /** Creates a room; the caller becomes its host and first participant. */
  async create({ name, playbackControl }) {
    const { data } = await api.post('/api/rooms', { name, playbackControl })
    return data
  },

  /** Joins a room. Joining a room you are already in changes nothing, so this is safe to repeat. */
  async join(code) {
    const { data } = await api.post(`${roomUrl(code)}/join`)
    return data
  },

  /** The room's current details. Only its participants may read them (403 otherwise). */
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
   * `onProgress` is called with a number from 0 to 1; `signal` cancels the upload.
   *
   * Small files go as one request; bigger ones are cut into chunks and sent a few at a time, and the
   * server assembles them when the last one arrived. Retries of a chunk are safe, because the server
   * keys the pieces by their position.
   */
  async uploadVideo(code, file, { title, signal, onProgress } = {}) {
    if (file && file.size > CHUNK_THRESHOLD_BYTES) {
      return uploadLarge({ code, file, title, signal, onProgress })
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
          onProgress?.(loaded / total)
        }
      },
    })
    return data
  },
}
