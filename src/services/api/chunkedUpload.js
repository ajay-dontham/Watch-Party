import { CanceledError } from 'axios'
import { api, ApiError, isCancelled } from '@/services/api/client'

/*
 * Large videos (and music rooms' songs, under /music/upload: see `target`) go to the backend in chunks:
 *
 *   POST   /api/rooms/{code}/video/upload/init                       { filename, title?, size } -> { uploadId, chunkSize, chunkCount }
 *   PUT    /api/rooms/{code}/video/upload/{uploadId}/chunks/{index}   the chunk's bytes; the chunk that completes the file answers with { playback }
 *   GET    /api/rooms/{code}/video/upload/{uploadId}                  { receivedIndexes, complete, playback? }: to resume, or to learn it finished
 *   DELETE /api/rooms/{code}/video/upload/{uploadId}                  gives up (frees the server's disk and the person's upload slot)
 *
 * A few chunks are in flight at once. A chunk is sent again after a network error, a stall or a
 * server error (the server ignores a chunk it already has, and answers a repeated last chunk with
 * the same result). An upload interrupted by a closed tab or a lost connection is resumed from the
 * chunks the server already has, the next time the same file is chosen in the same room.
 *
 * With `verifyChunks`, every chunk carries its SHA-256 (`Content-Digest: sha-256=:<base64>:`,
 * worked out from that chunk alone, never the whole file at once). The server checks it against
 * what arrived and refuses a damaged chunk (code CHUNK_DIGEST_MISMATCH), which is then sent again.
 */

export const CHUNKED_UPLOAD = {
  /** Chunks sent at the same time (the server accepts 4 per upload). */
  concurrency: 3,
  /** Tries per chunk. */
  attempts: 4,
  /** Pause before the next try, times the number of the try. */
  retryDelayMs: 1_000,
  /** A chunk whose bytes stop moving for this long is abandoned and sent again. */
  stallTimeoutMs: 30_000,
}

const STALLED = 'The upload stopped moving. Check your connection and try again.'

/** Where uploads of each kind go, and the field of the last answer that says what they did to the room. */
const TARGETS = {
  video: { path: 'video', result: 'playback' },
  music: { path: 'music', result: 'music' },
}

const uploadsUrl = (code, target = 'video') =>
  `/api/rooms/${encodeURIComponent(code)}/${TARGETS[target].path}/upload`

// Worth another try: no answer at all, a timeout, too many at once, trouble on the server, or a
// chunk that arrived damaged
const isRetryable = (error) =>
  error.status === 0 ||
  error.status === 408 ||
  error.status === 429 ||
  error.status >= 500 ||
  error.data?.code === 'CHUNK_DIGEST_MISMATCH'

/** A chunk's SHA-256, as a Content-Digest header value (RFC 9530). */
export async function contentDigestOf(blob) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))
  let binary = ''
  digest.forEach((byte) => {
    binary += String.fromCharCode(byte)
  })
  return `sha-256=:${btoa(binary)}:`
}

/** Waits, unless the signal aborts first (then rejects as cancelled). */
function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new CanceledError())
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(new CanceledError())
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

// ---- Remembering an upload, to resume it ------------------------------------------------------

// The same file (name, size, last change) to the same room, as the same kind of upload
const savedKey = (code, file, target) =>
  `watch-party.upload:${target === 'video' ? '' : `${target}:`}${code}:${file.name}:${file.size}:${file.lastModified ?? 0}`

function loadSaved(code, file, target) {
  try {
    return JSON.parse(localStorage.getItem(savedKey(code, file, target)))?.uploadId ?? null
  } catch {
    return null
  }
}

function save(code, file, target, uploadId) {
  try {
    localStorage.setItem(savedKey(code, file, target), JSON.stringify({ uploadId }))
  } catch {
    // Resuming is a convenience: without storage, an interrupted upload starts again
  }
}

function forget(code, file, target) {
  try {
    localStorage.removeItem(savedKey(code, file, target))
  } catch {
    // as above
  }
}

/**
 * The upload of this file that is still on the server, if any. Only an answer that it is gone
 * (or not this person's) forgets it: after a network error it is kept, to try again later.
 */
async function findResumable(code, file, target, signal) {
  const uploadId = loadSaved(code, file, target)
  if (!uploadId) {
    return null
  }
  try {
    const { data } = await api.get(`${uploadsUrl(code, target)}/${encodeURIComponent(uploadId)}`, {
      signal,
    })
    if (data.size !== file.size) {
      forget(code, file, target)
      return null
    }
    return data
  } catch (error) {
    if (error.status === 404 || error.status === 403 || error.status === 400) {
      forget(code, file, target)
      return null
    }
    throw error
  }
}

// ---- Sending --------------------------------------------------------------------------------

/**
 * Sends one chunk, trying again when that can help. `onBytes(n)` is told how many more bytes left
 * the browser (negative when a failed try's bytes have to be sent again).
 */
async function sendChunk({ code, target, uploadId, index, blob, verify, signal, onBytes }) {
  const digest = verify ? await contentDigestOf(blob) : null
  for (let attempt = 1; ; attempt += 1) {
    const thisTry = new AbortController()
    const forward = () => thisTry.abort()
    signal.addEventListener('abort', forward, { once: true })
    let sent = 0
    let stalled = false
    let watchdog
    const watch = () => {
      clearTimeout(watchdog)
      watchdog = setTimeout(() => {
        stalled = true
        thisTry.abort()
      }, CHUNKED_UPLOAD.stallTimeoutMs)
    }
    watch()
    try {
      const { data } = await api.put(
        `${uploadsUrl(code, target)}/${encodeURIComponent(uploadId)}/chunks/${index}`,
        blob,
        {
          signal: thisTry.signal,
          timeout: 0, // a slow connection takes as long as it takes; stalls are caught above
          headers: {
            'Content-Type': 'application/octet-stream',
            ...(digest ? { 'Content-Digest': digest } : {}),
          },
          onUploadProgress: ({ loaded }) => {
            onBytes(loaded - sent)
            sent = loaded
            watch()
          },
        },
      )
      onBytes(blob.size - sent) // all of it arrived, whatever the progress events said
      return data
    } catch (error) {
      onBytes(-sent) // what this try sent has to be sent again
      if (signal.aborted) {
        throw error
      }
      const failure = stalled ? new ApiError({ status: 0, message: STALLED, cause: error }) : error
      if (!(stalled || isRetryable(failure)) || attempt >= CHUNKED_UPLOAD.attempts) {
        throw failure
      }
      await wait(CHUNKED_UPLOAD.retryDelayMs * attempt, signal)
    } finally {
      clearTimeout(watchdog)
      signal.removeEventListener('abort', forward)
    }
  }
}

/**
 * Uploads `file` to room `code` in chunks and returns what it did to the room: the new playback
 * state of a video room, or (`target: 'music'`) the music of a music room.
 * `onProgress({ loaded, total })` follows the bytes as they leave; `signal` cancels (the server
 * then deletes what arrived). `details` are sent along when the upload starts (a song's artist,
 * album and duration); `verifyChunks` sends every chunk's SHA-256 for the server to check.
 */
export async function uploadInChunks({
  code,
  file,
  title,
  signal,
  onProgress,
  target = 'video',
  details = {},
  verifyChunks = false,
}) {
  const resultOf = (answer) => answer?.[TARGETS[target].result]
  // Stops every chunk at once: when the caller cancels, and when one chunk fails for good
  const stopAll = new AbortController()
  const stop = () => stopAll.abort()
  signal?.addEventListener('abort', stop, { once: true })
  if (signal?.aborted) {
    stopAll.abort()
  }

  let uploadId = null
  try {
    let status = await findResumable(code, file, target, stopAll.signal)
    if (status?.complete && resultOf(status)) {
      forget(code, file, target) // it finished, but its answer never arrived
      return resultOf(status)
    }
    if (!status) {
      const { data } = await api.post(
        `${uploadsUrl(code, target)}/init`,
        { filename: file.name, title: title || undefined, size: file.size, ...details },
        { signal: stopAll.signal },
      )
      status = { ...data, receivedIndexes: [] }
      save(code, file, target, data.uploadId)
    }
    uploadId = status.uploadId
    const { chunkSize, chunkCount } = status

    const sizeOf = (index) => Math.min(chunkSize, file.size - index * chunkSize)
    const received = new Set(status.receivedIndexes)
    let loaded = [...received].reduce((sum, index) => sum + sizeOf(index), 0)
    const report = () => onProgress?.({ loaded, total: file.size })
    report()

    const waiting = Array.from({ length: chunkCount }, (_, index) => index).filter(
      (index) => !received.has(index),
    )
    let finished = null
    const worker = async () => {
      while (waiting.length > 0 && !stopAll.signal.aborted) {
        const index = waiting.shift()
        const answer = await sendChunk({
          code,
          target,
          uploadId,
          index,
          blob: file.slice(index * chunkSize, index * chunkSize + sizeOf(index)),
          verify: verifyChunks,
          signal: stopAll.signal,
          onBytes: (bytes) => {
            loaded += bytes
            report()
          },
        })
        if (resultOf(answer)) {
          finished = resultOf(answer)
        }
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(CHUNKED_UPLOAD.concurrency, chunkCount) }, worker),
    )

    if (!finished) {
      // Every chunk was already there (a resumed upload): the server has the result
      const { data } = await api.get(
        `${uploadsUrl(code, target)}/${encodeURIComponent(uploadId)}`,
        {
          signal: stopAll.signal,
        },
      )
      finished = data.complete ? resultOf(data) : null
    }
    if (!finished) {
      throw new ApiError({ status: 0, message: 'The upload did not finish. Try again.' })
    }
    forget(code, file, target)
    return finished
  } catch (error) {
    stopAll.abort() // the other chunks stop too
    if (isCancelled(error) || signal?.aborted) {
      forget(code, file, target)
      if (uploadId) {
        // Frees the server's disk and this person's upload slot; best effort
        api.delete(`${uploadsUrl(code, target)}/${encodeURIComponent(uploadId)}`).catch(() => {})
      }
    } else if (error.status === 404 || error.status === 400) {
      forget(code, file, target) // gone, or refused for good: nothing to resume
    }
    throw error
  } finally {
    signal?.removeEventListener('abort', stop)
  }
}
