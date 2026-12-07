// A stand-in for the backend, so browser tests run without it.
//
// Signing in: behaves like the real thing. Signing in starts a session that /refresh keeps
// returning (the real backend does this with an HttpOnly cookie) until /logout ends it.
//
// Rooms: kept in memory, over REST and over the WebSocket (a small STOMP server that applies the
// real backend's rules for connecting). Tests play everyone else in the room through the returned
// helpers (`addParticipant`, `hostDisconnects`, `closeRoom`, `dropConnections`...).
//
// Chat: messages are kept per room, sent back as history on subscribing, and broadcast.
//
// Video: the room's video can be set from a link or an upload, as on the real backend. A real
// (tiny) video file is served for uploads and for SAMPLE_VIDEO_URL, with Range support, so the
// browser's own player really plays. YouTube's player API is replaced by a small imitation:
// tests must not depend on youtube.com.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** A real video: WebM, 9 seconds, 320x180, about 115 kB. */
export const SAMPLE_VIDEO_FILE = fileURLToPath(new URL('../fixtures/sample.webm', import.meta.url))
export const SAMPLE_VIDEO_SECONDS = 9
/** Direct links for tests to paste: one that plays, one whose file does not exist. */
export const SAMPLE_VIDEO_URL = 'https://videos.example/sample.webm'
export const MISSING_VIDEO_URL = 'https://videos.example/missing.mp4'
/** YouTube links: one that plays (in the imitation player), one whose owner forbids embedding. */
export const YOUTUBE_URL = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'
export const YOUTUBE_BLOCKED_URL = 'https://youtu.be/BLOCKED0000'

const sampleVideo = readFileSync(SAMPLE_VIDEO_FILE)

/** Serves a file the way a video server does: the whole thing, or the byte range asked for. */
function fulfillVideo(route, bytes, contentType = 'video/webm') {
  const headers = { 'accept-ranges': 'bytes', 'content-type': contentType }
  const range = /^bytes=(\d*)-(\d*)$/.exec(route.request().headers().range ?? '')
  if (!range) {
    return route.fulfill({ status: 200, headers, body: bytes })
  }
  const last = bytes.length - 1
  // "bytes=-500" means the last 500 bytes
  const start = range[1] ? Number(range[1]) : Math.max(bytes.length - Number(range[2]), 0)
  const end = range[1] && range[2] ? Math.min(Number(range[2]), last) : last
  if (start > end) {
    return route.fulfill({
      status: 416,
      headers: { ...headers, 'content-range': `bytes */${bytes.length}` },
    })
  }
  return route.fulfill({
    status: 206,
    headers: { ...headers, 'content-range': `bytes ${start}-${end}/${bytes.length}` },
    body: bytes.subarray(start, end + 1),
  })
}

// What the page gets instead of https://www.youtube.com/iframe_api: an imitation of YT.Player
// that keeps time like a playing video. Video id BLOCKED0000 fails the way a video does whose
// owner has disabled embedding.
const FAKE_YOUTUBE_API = `
(() => {
  const DURATION = 212
  class Player {
    constructor(element, options) {
      this.options = options
      this.state = -1
      this.position = 0
      this.startedAt = null
      this.volume = 100
      this.muted = false
      this.rate = 1
      this.frame = document.createElement('div')
      this.frame.dataset.testid = 'youtube-player'
      this.frame.dataset.videoId = options.videoId
      this.frame.dataset.host = options.host
      this.frame.dataset.controls = String(options.playerVars.controls)
      this.frame.style.cssText = 'width:100%;height:100%;background:#111'
      // Like the real one: a click on the picture plays or pauses, whatever the page thinks
      this.frame.addEventListener('click', () => (this.state === 1 ? this.pauseVideo() : this.playVideo()))
      element.replaceWith(this.frame)
      setTimeout(() => {
        if (options.videoId === 'BLOCKED0000') {
          options.events.onError({ data: 101 })
        } else {
          options.events.onReady({ target: this })
        }
      }, 50)
    }
    change(state) {
      this.state = state
      this.frame.dataset.state = String(state)
      this.options.events.onStateChange({ data: state })
    }
    getCurrentTime() {
      const played = this.startedAt === null ? 0 : ((Date.now() - this.startedAt) / 1000) * this.rate
      return Math.min(this.position + played, DURATION)
    }
    playVideo() {
      if (this.state !== 1) {
        this.startedAt = Date.now()
        this.change(1)
      }
    }
    pauseVideo() {
      this.position = this.getCurrentTime()
      this.startedAt = null
      this.change(2)
    }
    seekTo(seconds) {
      this.position = seconds
      if (this.startedAt !== null) {
        this.startedAt = Date.now()
      }
    }
    getDuration() { return DURATION }
    getVideoLoadedFraction() { return 0.5 }
    getVolume() { return this.volume }
    setVolume(volume) { this.volume = volume }
    isMuted() { return this.muted }
    mute() { this.muted = true }
    unMute() { this.muted = false }
    getPlaybackRate() { return this.rate }
    setPlaybackRate(rate) { this.rate = rate }
    destroy() { this.frame.remove() }
  }
  window.YT = { Player, PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 } }
  window.onYouTubeIframeAPIReady?.()
})()
`

const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']

/** Turns a link into a video source, with the real backend's rules (see VideoSource.java). */
function sourceFromUrl(url, title) {
  if (!/^https?:\/\/\S+$/i.test(url ?? '')) {
    throw new Error('Video URL must start with http:// or https://')
  }
  const base = title ? { title } : {}
  if (!YOUTUBE_HOSTS.includes(new URL(url).hostname)) {
    return { type: 'DIRECT_URL', url, ...base }
  }
  const videoId = /(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/)([\w-]{11})/.exec(url)?.[1]
  if (!videoId) {
    throw new Error('That YouTube link does not point to a video')
  }
  return { type: 'YOUTUBE', url, videoId, ...base }
}

/**
 * The fake server's clock runs this far ahead of the browser's, like a device whose clock is
 * wrong. Playback only lines up if the page measures the difference and allows for it.
 */
export const SERVER_CLOCK_AHEAD_MS = 95_000
const serverNow = () => Date.now() + SERVER_CLOCK_AHEAD_MS

/**
 * A playback state as the real backend sends it (PlaybackState.java): times are the server's,
 * in epoch milliseconds. `at` is the position in seconds, `ago` how long ago it was set.
 */
function newPlayback(source = null, version = 0, { playing = false, at = 0, ago = 0 } = {}) {
  return {
    ...(source ? { source } : {}),
    playing,
    positionMs: Math.round(at * 1000),
    playbackRate: 1,
    updatedAt: serverNow() - ago,
    version,
    serverTime: serverNow(),
  }
}

const ACCOUNT = { email: 'asha@example.com', password: 'secret-password', displayName: 'Asha' }
const MAX_PARTICIPANTS = 4
const CLOSE_ROOM_CLOSED = 4000
const CLOSE_LEFT_ROOM = 4001

function sessionFor(user) {
  return {
    accessToken: `fake-access-token-for-${user.userId}`,
    tokenType: 'Bearer',
    expiresIn: user.guest ? 43_200_000 : 900_000,
    ...user,
  }
}

function problem(route, status, detail) {
  return route.fulfill({ status, json: { status, detail } })
}

// `online`: connected to the room right now. Everyone a test adds is; the page's own user is
// once its WebSocket connects.
const participant = ({ userId, displayName, guest }, online = true) => ({
  id: userId,
  displayName,
  guest,
  joinedAt: new Date().toISOString(),
  online,
})

const otherPerson = (displayName) => ({ userId: `other-${displayName}`, displayName, guest: true })

// ---- STOMP frames: COMMAND, header lines, a blank line, the body, a NUL byte ----

function parseFrame(text) {
  const frame = text.replace(/\0$/, '')
  if (!frame.trim()) {
    return null // a heartbeat
  }
  const separator = frame.indexOf('\n\n')
  const [command, ...headerLines] = frame.slice(0, separator).split('\n')
  const headers = Object.fromEntries(
    headerLines.map((line) => {
      const colon = line.indexOf(':')
      return [line.slice(0, colon), line.slice(colon + 1)]
    }),
  )
  return { command, headers, body: frame.slice(separator + 2) }
}

function buildFrame(command, headers, body = '') {
  const headerLines = Object.entries(headers).map(([name, value]) => `${name}:${value}`)
  return `${[command, ...headerLines].join('\n')}\n\n${body}\0`
}

/**
 * Installs the fake on a page (or a whole browser context).
 * `signedInAs` starts with an existing session; `rooms` with existing rooms.
 * `asleepFor` is how many health checks get no answer at first, as while a host that put the
 * backend to sleep starts it again.
 */
export async function fakeBackend(
  page,
  { signedInAs = null, rooms: initialRooms = [], asleepFor = 0 } = {},
) {
  let current = signedInAs
  // This page's own copy: a test that registers must not change the account of the next test
  const account = { ...ACCOUNT }
  let unansweredChecks = asleepFor
  let healthChecks = 0
  // Chunked uploads (ChunkedUploadService.java), by id: { id, code, filename, title, size, received }
  const chunkedSessions = new Map()
  const chunkedLog = [] // what the page did with them: 'init', 'chunk 0', 'status', 'cancel'...
  let chunkDelayMs = 0
  const CHUNK_SIZE = 4 * 1024 * 1024
  const requests = []
  const rooms = new Map(initialRooms.map((room) => [room.code, structuredClone(room)]))
  const connections = new Set()
  const socketLog = []
  const uploads = []
  const commandLog = []
  const chatLog = []
  let chatBehaviour = 'normal'
  let messageId = 0
  let refusal = null

  const connectionsIn = (code) => [...connections].filter((connection) => connection.code === code)

  /** Sends a message to everyone in the room who subscribed to `destination`, like the real broker. */
  function broadcast(code, destination, payload) {
    const body = JSON.stringify(payload)
    for (const { ws, subscriptions } of connectionsIn(code)) {
      const subscription = subscriptions.get(destination)
      if (subscription) {
        ws.send(
          buildFrame(
            'MESSAGE',
            {
              destination,
              subscription,
              'message-id': String(++messageId),
              'content-type': 'application/json',
            },
            body,
          ),
        )
      }
    }
  }

  /** Broadcasts a room event (someone joined, the host went offline...). */
  function emit(code, event) {
    broadcast(code, `/topic/rooms/${code}`, {
      roomCode: code,
      timestamp: new Date(serverNow()).toISOString(),
      ...event,
    })
  }

  /** Someone's first connection opened, or their last one closed: the room's details and an event say so. */
  function setOnline(code, userId, online) {
    const who = rooms.get(code)?.participants.find(({ id }) => id === userId)
    if (who && who.online !== online) {
      who.online = online
      emit(code, {
        type: online ? 'PARTICIPANT_ONLINE' : 'PARTICIPANT_OFFLINE',
        participantId: userId,
      })
    }
  }

  /** Answers one connection privately, on a /user/queue/... destination it subscribed to. */
  function reply({ ws, subscriptions }, destination, payload) {
    const subscription = subscriptions.get(destination)
    if (subscription) {
      ws.send(
        buildFrame(
          'MESSAGE',
          {
            destination,
            subscription,
            'message-id': String(++messageId),
            'content-type': 'application/json',
          },
          JSON.stringify(payload),
        ),
      )
    }
  }

  /**
   * A play, pause or seek (PlaybackCommand): the room gets a new state with the server's time
   * and the next version. Returns why it is refused, or null.
   */
  function applyCommand(code, command, userId) {
    const room = rooms.get(code)
    if (refusal) {
      return refusal
    }
    if (room.playbackControl === 'HOST_ONLY' && room.hostId !== userId) {
      return 'Only the host can control playback in this room'
    }
    if (!room.playback.source) {
      return 'Choose a video first'
    }
    if (typeof command.playing !== 'boolean' || !Number.isInteger(command.positionMs)) {
      return 'Invalid message'
    }
    // Made from an older state, and someone else changed the room since: refused
    if (
      Number.isInteger(command.version) &&
      command.version < room.playback.version &&
      room.playback.updatedBy !== userId
    ) {
      return 'Someone else changed the playback at the same moment.'
    }
    room.playback = {
      ...room.playback,
      playing: command.playing,
      positionMs: command.positionMs,
      updatedAt: serverNow(),
      updatedBy: userId,
      version: room.playback.version + 1,
      serverTime: serverNow(),
    }
    commandLog.push({ ...command, userId })
    broadcast(code, `/topic/rooms/${code}/playback`, room.playback)
    return null
  }

  /**
   * Chunked uploads, like the real backend: the page says the file's name and size, sends the
   * chunks (raw bodies, any order), and the chunk that completes the file makes it the room's
   * video. As with single uploads, the sample video is served in its place.
   */
  async function chunkedUploadRoute(route, room, method, [first, second, index]) {
    if (method === 'POST' && first === 'init') {
      const { filename = '', title, size } = route.request().postDataJSON() ?? {}
      chunkedLog.push('init')
      if (!/\.(mp4|m4v|mov|webm|mkv|ogv)$/i.test(filename)) {
        return problem(
          route,
          400,
          'Unsupported file. Upload an MP4, M4V, MOV, WebM, MKV or OGV video',
        )
      }
      const id = `upload-${chunkedSessions.size + 1}`
      const chunkCount = Math.ceil(size / CHUNK_SIZE)
      chunkedSessions.set(id, {
        id,
        code: room.code,
        filename,
        title,
        size,
        chunkCount,
        received: new Set(),
      })
      return route.fulfill({ json: { uploadId: id, chunkSize: CHUNK_SIZE, chunkCount } })
    }
    const session = chunkedSessions.get(first)
    if (!session || session.code !== room.code) {
      return problem(route, 404, 'Upload not found')
    }
    if (method === 'DELETE') {
      chunkedLog.push('cancel')
      chunkedSessions.delete(session.id)
      return route.fulfill({ status: 204 })
    }
    if (method === 'GET') {
      chunkedLog.push('status')
      return route.fulfill({
        json: {
          uploadId: session.id,
          size: session.size,
          chunkSize: CHUNK_SIZE,
          chunkCount: session.chunkCount,
          receivedIndexes: [...session.received].sort((a, b) => a - b),
          complete: Boolean(session.playback),
          ...(session.playback ? { playback: session.playback } : {}),
        },
      })
    }
    if (method === 'PUT' && second === 'chunks') {
      const position = Number(index)
      chunkedLog.push(`chunk ${position}`)
      if (chunkDelayMs) {
        await new Promise((resolve) => setTimeout(resolve, chunkDelayMs))
      }
      if (!chunkedSessions.has(session.id)) {
        return route.abort('failed').catch(() => {}) // cancelled while it was arriving
      }
      const expected = Math.min(CHUNK_SIZE, session.size - position * CHUNK_SIZE)
      const length = route.request().postDataBuffer()?.length ?? 0
      if (length !== expected) {
        return problem(route, 400, `Chunk ${position} must be ${expected} bytes, not ${length}`)
      }
      session.received.add(position)
      if (session.received.size === session.chunkCount && !session.playback) {
        const upload = {
          id: `00000000-0000-4000-8000-${String(uploads.length + 1).padStart(12, '0')}`,
          code: room.code,
          filename: session.filename,
          bytes: sampleVideo,
        }
        uploads.push(upload)
        session.playback = setVideo(
          room.code,
          {
            type: 'UPLOAD',
            url: `/api/rooms/${room.code}/video/file/${upload.id}`,
            title: session.title || session.filename.replace(/\.[^.]+$/, ''),
          },
          current.userId,
        )
      }
      return route.fulfill({
        json: {
          index: position,
          uploadedChunks: session.received.size,
          uploadedBytes: [...session.received].reduce(
            (sum, i) => sum + Math.min(CHUNK_SIZE, session.size - i * CHUNK_SIZE),
            0,
          ),
          playback: session.received.size === session.chunkCount ? session.playback : null,
        },
      })
    }
    return problem(route, 404, 'Not found')
  }

  /**
   * A chat message (ChatService.java): the server adds who and when, keeps the last 100 and
   * tells the room, the sender included. Returns why it is refused, or null.
   */
  function sayInChat(code, text, sender, { fromThePage = true } = {}) {
    if (fromThePage) {
      chatLog.push(text)
      if (chatBehaviour === 'lose') {
        return null // accepted by nobody: as if it never arrived
      }
      if (chatBehaviour !== 'normal') {
        return chatBehaviour
      }
    }
    if (typeof text !== 'string' || !text.trim()) {
      return 'text: Message cannot be empty'
    }
    if (text.length > 500) {
      return 'text: Message cannot exceed 500 characters'
    }
    const room = rooms.get(code)
    const message = {
      id: `00000000-0000-4000-9000-${String(++messageId).padStart(12, '0')}`,
      senderId: sender.userId,
      senderName: sender.displayName,
      text: text.trim(),
      sentAt: serverNow(),
    }
    room.chat = [...room.chat, message].slice(-100)
    broadcast(code, `/topic/rooms/${code}/chat`, message)
    return null
  }

  /** The room's details as answered right now: with the server's clock at this moment. */
  function asSeenNow(room) {
    return { ...room, playback: { ...room.playback, serverTime: serverNow() } }
  }

  /** Makes `source` the room's video and tells the room, as the real backend does. */
  function setVideo(code, source, updatedBy) {
    const room = rooms.get(code)
    room.playback = { ...newPlayback(source, room.playback.version + 1), updatedBy }
    broadcast(code, `/topic/rooms/${code}/playback`, room.playback)
    return room.playback
  }

  function closeConnections(code, closeCode, only = () => true) {
    for (const connection of connectionsIn(code).filter(only)) {
      connections.delete(connection)
      connection.ws.close({ code: closeCode, reason: 'closed by the fake backend' })
    }
  }

  function closeRoom(code, reason = 'HOST_LEFT') {
    rooms.delete(code)
    emit(code, { type: 'ROOM_CLOSED', reason })
    closeConnections(code, CLOSE_ROOM_CLOSED)
  }

  // The health check the app makes before its first request, and again after a quiet spell.
  // (Not listed in `requests`, which tests compare with the calls they expect.)
  await page.route('**/actuator/health', (route) => {
    healthChecks += 1
    if (unansweredChecks > 0) {
      unansweredChecks -= 1
      return route.abort('connectionrefused')
    }
    return route.fulfill({ json: { status: 'UP' } })
  })

  await page.route('**/api/auth/*', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const body = request.postDataJSON() ?? {}
    requests.push(path)

    switch (path) {
      case '/api/auth/refresh':
        return current
          ? route.fulfill({ json: sessionFor(current) })
          : problem(route, 401, 'Unauthorized')

      case '/api/auth/guest':
        current = { userId: 'guest-1', displayName: body.displayName, guest: true }
        return route.fulfill({
          json: { ...sessionFor(current), guestId: current.userId, userId: undefined },
        })

      case '/api/auth/login':
        if (body.email !== account.email || body.password !== account.password) {
          return problem(route, 401, 'Invalid email or password')
        }
        current = {
          userId: 'user-1',
          displayName: account.displayName,
          email: account.email,
          guest: false,
        }
        return route.fulfill({ json: sessionFor(current) })

      case '/api/auth/register':
        if (body.email === account.email) {
          return problem(route, 409, 'Email is already registered')
        }
        account.email = body.email
        account.password = body.password
        account.displayName = body.displayName
        return route.fulfill({
          status: 201,
          json: { message: 'User registered successfully', userId: 'user-1' },
        })

      case '/api/auth/logout':
        current = null
        return route.fulfill({ status: 204 })

      default:
        return problem(route, 404, 'Not found')
    }
  })

  for (const room of rooms.values()) {
    room.playback ??= newPlayback()
    room.chat ??= []
  }

  // The video links tests paste, and YouTube's player API
  await page.route('https://videos.example/**', (route) =>
    route.request().url().split('?')[0] === SAMPLE_VIDEO_URL // with or without a query
      ? fulfillVideo(route, sampleVideo)
      : route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not found' }),
  )
  await page.route('https://www.youtube.com/iframe_api', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_YOUTUBE_API }),
  )

  await page.route('**/api/rooms**', async (route) => {
    const request = route.request()
    const [, , , rawCode, action, ...rest] = new URL(request.url()).pathname.split('/')
    const method = request.method()
    requests.push(`${method} ${new URL(request.url()).pathname}`)

    // GET /api/rooms/{code}/video/file/{id}: public, like the real one. The address is the key.
    if (method === 'GET' && action === 'video' && rest[0] === 'file') {
      const upload = uploads.find(({ id, code }) => id === rest[1] && code === rawCode)
      return upload && rooms.get(rawCode)?.playback.source?.url.endsWith(upload.id)
        ? fulfillVideo(route, upload.bytes)
        : problem(route, 404, 'Video not found')
    }

    if (!current) {
      return route.fulfill({ status: 401 })
    }

    // POST /api/rooms
    if (!rawCode && method === 'POST') {
      const body = request.postDataJSON()
      const room = {
        code: 'NEW234',
        name: body.name,
        hostId: current.userId,
        hostName: current.displayName,
        createdAt: new Date().toISOString(),
        playbackControl: body.playbackControl ?? 'EVERYONE',
        maxParticipants: MAX_PARTICIPANTS,
        participants: [participant(current, false)],
        // The host has not connected yet, and has until then to do so
        hostOnline: false,
        hostGraceDeadline: new Date(serverNow() + 30_000).toISOString(),
        playback: newPlayback(),
        chat: [],
      }
      rooms.set(room.code, room)
      return route.fulfill({ status: 201, json: room })
    }

    const room = rooms.get(rawCode?.toUpperCase())
    if (!room) {
      return problem(route, 404, 'Room not found')
    }
    const isMember = room.participants.some(({ id }) => id === current.userId)

    if (method === 'POST' && action === 'join') {
      if (!isMember) {
        if (room.participants.length >= room.maxParticipants) {
          return problem(route, 409, 'Room is full')
        }
        const joined = participant(current, false)
        room.participants.push(joined)
        emit(room.code, { type: 'PARTICIPANT_JOINED', participant: joined })
      }
      return route.fulfill({ json: asSeenNow(room) })
    }
    if (method === 'GET' && !action) {
      return isMember
        ? route.fulfill({ json: asSeenNow(room) })
        : problem(route, 403, 'Join the room to see its details')
    }
    if (method === 'POST' && action === 'leave') {
      const leaver = current.userId
      await route.fulfill({ status: 204 })
      if (room.hostId === leaver) {
        closeRoom(room.code, 'HOST_LEFT')
      } else {
        room.participants = room.participants.filter(({ id }) => id !== leaver)
        emit(room.code, { type: 'PARTICIPANT_LEFT', participantId: leaver })
        closeConnections(room.code, CLOSE_LEFT_ROOM, (connection) => connection.userId === leaver)
      }
      return undefined
    }

    if (action === 'video') {
      if (!isMember) {
        return problem(route, 403, 'Join the room first')
      }
      if (room.playbackControl === 'HOST_ONLY' && room.hostId !== current.userId) {
        return problem(route, 403, 'Only the host can control playback in this room')
      }
      // PUT /api/rooms/{code}/video
      if (method === 'PUT' && rest.length === 0) {
        const body = request.postDataJSON() ?? {}
        try {
          const source = sourceFromUrl(body.url, body.title)
          return route.fulfill({ json: setVideo(room.code, source, current.userId) })
        } catch (error) {
          return problem(route, 400, error.message)
        }
      }
      // Chunked uploads: init, PUT chunks/{index}, GET status, DELETE
      if (rest[0] === 'upload' && rest.length > 1) {
        return chunkedUploadRoute(route, room, method, rest.slice(1))
      }
      // POST /api/rooms/{code}/video/upload
      if (method === 'POST' && rest[0] === 'upload') {
        // The browser shows a test the form's fields but not the bytes of the file in it, so
        // this goes by the file's name (the real backend also checks its content) and serves
        // the sample video back in its place.
        const form = request.postDataBuffer()?.toString('latin1') ?? ''
        const filename = /name="file"; filename="([^"]*)"/.exec(form)?.[1] ?? ''
        if (!/\.(mp4|m4v|mov|webm|mkv|ogv)$/i.test(filename)) {
          return problem(
            route,
            400,
            'Unsupported file. Upload an MP4, M4V, MOV, WebM, MKV or OGV video',
          )
        }
        const upload = {
          id: `00000000-0000-4000-8000-${String(uploads.length + 1).padStart(12, '0')}`,
          code: room.code,
          filename,
          bytes: sampleVideo,
        }
        uploads.push(upload)
        const source = {
          type: 'UPLOAD',
          url: `/api/rooms/${room.code}/video/file/${upload.id}`,
          title: filename.replace(/\.[^.]+$/, ''),
        }
        return route.fulfill({ json: setVideo(room.code, source, current.userId) })
      }
    }
    return problem(route, 404, 'Not found')
  })

  // The WebSocket endpoint: just enough STOMP for the app's client, with the backend's rules
  await page.routeWebSocket(/\/ws$/, (ws) => {
    const connection = { ws, code: null, userId: null, subscriptions: new Map() }
    socketLog.push({ url: ws.url(), connectHeaders: null })
    const logEntry = socketLog.at(-1)

    const refuse = (reason) => {
      ws.send(buildFrame('ERROR', { message: reason }))
      ws.close({ code: 1002, reason: 'refused' })
    }

    ws.onMessage((message) => {
      const frame = parseFrame(String(message))
      if (!frame) {
        return
      }
      switch (frame.command) {
        case 'CONNECT':
        case 'STOMP': {
          logEntry.connectHeaders = frame.headers
          const room = rooms.get(frame.headers.room)
          const expectedToken = current && `Bearer ${sessionFor(current).accessToken}`
          if (!current || frame.headers.Authorization !== expectedToken) {
            return refuse('Missing or invalid token')
          }
          if (!room) {
            return refuse('Room not found')
          }
          if (!room.participants.some(({ id }) => id === current.userId)) {
            return refuse('Join the room before connecting')
          }
          connection.code = room.code
          connection.userId = current.userId
          connections.add(connection)
          ws.send(buildFrame('CONNECTED', { version: '1.2', 'heart-beat': '0,0' }))
          setOnline(room.code, current.userId, true)
          if (room.hostId === current.userId && !room.hostOnline) {
            room.hostOnline = true
            delete room.hostGraceDeadline
            emit(room.code, { type: 'HOST_ONLINE' })
          }
          return undefined
        }
        case 'SUBSCRIBE': {
          const { destination, id } = frame.headers
          connection.subscriptions.set(destination, id)
          // Subscribing to the chat's address is answered once, with the recent messages
          if (destination === `/app/rooms/${connection.code}/chat`) {
            reply(connection, destination, rooms.get(connection.code).chat)
          }
          return undefined
        }
        case 'UNSUBSCRIBE':
          for (const [destination, id] of connection.subscriptions) {
            if (id === frame.headers.id) {
              connection.subscriptions.delete(destination)
            }
          }
          return undefined
        case 'SEND': {
          const body = JSON.parse(frame.body || '{}')
          const { destination } = frame.headers
          if (destination === `/app/rooms/${connection.code}/time`) {
            return reply(connection, '/user/queue/time', {
              clientTime: body.clientTime,
              serverTime: serverNow(),
            })
          }
          if (destination === `/app/rooms/${connection.code}/playback`) {
            const message = applyCommand(connection.code, body, connection.userId)
            return message
              ? reply(connection, '/user/queue/errors', { message, destination })
              : undefined
          }
          if (destination === `/app/rooms/${connection.code}/chat`) {
            const message = sayInChat(connection.code, body.text, {
              userId: connection.userId,
              displayName: current.displayName,
            })
            return message
              ? reply(connection, '/user/queue/errors', { message, destination })
              : undefined
          }
          return refuse('Not allowed to send to this destination')
        }
        case 'DISCONNECT':
          connections.delete(connection)
          if (frame.headers.receipt) {
            ws.send(buildFrame('RECEIPT', { 'receipt-id': frame.headers.receipt }))
          }
          return undefined
        default:
          return undefined
      }
    })
    ws.onClose(() => {
      connections.delete(connection)
      const { code, userId } = connection
      if (code && !connectionsIn(code).some((other) => other.userId === userId)) {
        setOnline(code, userId, false) // that was their last connection
      }
    })
  })

  return {
    /** Paths of the REST calls the page made. */
    requests,
    /** How many times the page checked whether the backend is up. */
    healthChecks: () => healthChecks,
    rooms,
    /** One entry per WebSocket the page opened: { url, connectHeaders }. */
    socketLog,
    /** How many live connections the room has right now. */
    connectionCount: (code) => connectionsIn(code).length,

    /** Someone else joins the room. With `silently`, no event is sent (as if it were missed). */
    addParticipant(code, displayName, { silently = false } = {}) {
      const joined = participant(otherPerson(displayName))
      rooms.get(code).participants.push(joined)
      if (!silently) {
        emit(code, { type: 'PARTICIPANT_JOINED', participant: joined })
      }
    },
    /** Someone else leaves the room. */
    removeParticipant(code, displayName) {
      const { userId } = otherPerson(displayName)
      const room = rooms.get(code)
      room.participants = room.participants.filter(({ id }) => id !== userId)
      emit(code, { type: 'PARTICIPANT_LEFT', participantId: userId })
    },
    /** The host's last connection drops: the room will close in `seconds` unless they return. */
    hostDisconnects(code, seconds = 30, { silently = false } = {}) {
      const room = rooms.get(code)
      room.hostOnline = false
      room.hostGraceDeadline = new Date(serverNow() + seconds * 1000).toISOString()
      room.participants.find(({ id }) => id === room.hostId).online = false
      if (!silently) {
        emit(code, { type: 'PARTICIPANT_OFFLINE', participantId: room.hostId })
        emit(code, { type: 'HOST_OFFLINE', hostGraceDeadline: room.hostGraceDeadline })
      }
    },
    hostReturns(code) {
      const room = rooms.get(code)
      room.hostOnline = true
      delete room.hostGraceDeadline
      room.participants.find(({ id }) => id === room.hostId).online = true
      emit(code, { type: 'PARTICIPANT_ONLINE', participantId: room.hostId })
      emit(code, { type: 'HOST_ONLINE' })
    },
    /** Someone else loses their connection (a closed tab, a lost network) without leaving. */
    participantGoesOffline(code, displayName) {
      setOnline(code, otherPerson(displayName).userId, false)
    },
    participantComesBack(code, displayName) {
      setOnline(code, otherPerson(displayName).userId, true)
    },
    /**
     * The page's own user is removed from the room, as the real backend does with someone who
     * stayed disconnected for too long. Their connection, if any, is closed like after leaving.
     */
    removeForBeingAway(code) {
      const room = rooms.get(code)
      room.participants = room.participants.filter(({ id }) => id !== current.userId)
      emit(code, { type: 'PARTICIPANT_LEFT', participantId: current.userId })
      closeConnections(code, CLOSE_LEFT_ROOM, (connection) => connection.userId === current.userId)
    },
    /** The watch party ends: 'HOST_LEFT' or 'HOST_TIMEOUT'. */
    closeRoom,
    /** Someone else in the room chooses a video by pasting `url`. */
    someoneSetsVideo(code, url, title) {
      return setVideo(code, sourceFromUrl(url, title), rooms.get(code).hostId)
    },
    /**
     * Someone else in the room (its host) plays, pauses or seeks: `{ playing, at }`, with `at`
     * in seconds.
     */
    someoneSendsPlayback(code, { playing, at }) {
      const room = rooms.get(code)
      const before = refusal
      refusal = null
      applyCommand(code, { playing, positionMs: Math.round(at * 1000) }, room.hostId)
      commandLog.pop() // not one of the page's
      refusal = before
    },
    /** The playback commands the page sent and the server accepted: [{ playing, positionMs, version, userId }]. */
    commands: commandLog,
    /** What the page did with chunked uploads, in order: 'init', 'chunk 0', 'status', 'cancel'... */
    chunkedUploads: chunkedLog,
    /** Every chunk of a chunked upload takes this long to arrive. */
    uploadsSlowly(ms) {
      chunkDelayMs = ms
    },
    /** Where the room's video should be right now, in seconds, by the server's reckoning. */
    expectedPosition(code) {
      const { playing, positionMs, updatedAt, playbackRate } = rooms.get(code).playback
      return (positionMs + (playing ? (serverNow() - updatedAt) * playbackRate : 0)) / 1000
    },
    /** Someone else in the room says something. With `silently`, nobody is told (as if missed). */
    someoneSays(code, displayName, text, { silently = false } = {}) {
      const room = rooms.get(code)
      const host = room.participants.find(({ id }) => id === room.hostId)
      const sender =
        displayName === host.displayName
          ? { userId: host.id, displayName }
          : otherPerson(displayName)
      if (silently) {
        room.chat.push({
          id: `00000000-0000-4000-9000-${String(++messageId).padStart(12, '0')}`,
          senderId: sender.userId,
          senderName: sender.displayName,
          text,
          sentAt: serverNow(),
        })
      } else {
        sayInChat(code, text, sender, { fromThePage: false })
      }
    },
    /** Every chat text the page sent, accepted or not. */
    chatSent: chatLog,
    /**
     * What the server does with the page's chat messages from now on: 'normal', 'lose' (they
     * vanish, as on a broken connection), or a reason to refuse them with.
     */
    chatBehaves(behaviour) {
      chatBehaviour = behaviour
    },
    /** From now on the server refuses the page's playback commands with this reason (null: accepts). */
    refuseCommands(message) {
      refusal = message
    },
    /** The files uploaded so far: [{ id, code, filename }]. */
    uploads,
    /** The network drops every connection to the room; clients are expected to reconnect. */
    dropConnections(code) {
      closeConnections(code, 1011)
    },
  }
}

export const TEST_ACCOUNT = { email: 'asha@example.com', password: 'secret-password' }

/**
 * A room hosted by someone else, with `others` already in it. `video` is the link of the video
 * the room is already watching, if any. Note that the state is stamped with the time of this
 * call: create the room right before opening the page.
 */
export function someoneElsesRoom(
  code,
  { others = [], playbackControl = 'EVERYONE', video = null, videoTitle, playback, chat = [] } = {},
) {
  const host = { userId: 'host-ravi', displayName: 'Ravi', guest: false }
  return {
    code,
    name: "Ravi's movie night",
    hostId: host.userId,
    hostName: host.displayName,
    createdAt: new Date().toISOString(),
    playbackControl,
    // `chat`: [[name, text], ...] said before the page opens ('Ravi' is the host)
    chat: chat.map(([displayName, text], index) => ({
      id: `00000000-0000-4000-a000-${String(index + 1).padStart(12, '0')}`,
      senderId: displayName === host.displayName ? host.userId : otherPerson(displayName).userId,
      senderName: displayName,
      text,
      sentAt: serverNow() - (chat.length - index) * 60_000,
    })),
    // `playback`: { playing, at, ago } to start with a video that is already playing or moved
    playback: video ? newPlayback(sourceFromUrl(video, videoTitle), 1, playback) : newPlayback(),
    maxParticipants: MAX_PARTICIPANTS,
    participants: [
      participant(host),
      ...others.map((displayName) => participant(otherPerson(displayName))),
    ],
    hostOnline: true,
  }
}
