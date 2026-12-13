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

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** A real video: WebM, 9 seconds, 320x180, about 115 kB. */
export const SAMPLE_VIDEO_FILE = fileURLToPath(new URL('../fixtures/sample.webm', import.meta.url))
export const SAMPLE_VIDEO_SECONDS = 9
/** Direct links for tests to paste: one that plays, one whose file does not exist. */
export const SAMPLE_VIDEO_URL = 'https://videos.example/sample.webm'
export const MISSING_VIDEO_URL = 'https://videos.example/missing.mp4'
/**
 * A real song for music rooms: WAV, 10 seconds of a quiet tone, 8 kHz 8-bit mono, 80 kB. (The
 * sample video has no sound, and not every browser plays a silent video in an <audio> element.)
 */
export const SAMPLE_AUDIO_FILE = fileURLToPath(new URL('../fixtures/sample.wav', import.meta.url))
export const SAMPLE_AUDIO_SECONDS = 10
export const SAMPLE_AUDIO_URL = 'https://videos.example/sample.wav'
/** YouTube links: one that plays (in the imitation player), one whose owner forbids embedding. */
export const YOUTUBE_URL = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'
export const YOUTUBE_BLOCKED_URL = 'https://youtu.be/BLOCKED0000'

const sampleVideo = readFileSync(SAMPLE_VIDEO_FILE)
const sampleAudio = readFileSync(SAMPLE_AUDIO_FILE)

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

// What the page gets instead of https://open.spotify.com/embed/iframe-api/v1: an imitation of
// Spotify's iFrame API that behaves as the real one was measured to (updates once a second, a
// 30-second preview, position equal to duration at the end).
const FAKE_SPOTIFY_API = `
(() => {
  const DURATION = 29713
  class Controller {
    constructor(element, options) {
      this.listeners = {}
      this.position = 0
      this.startedAt = null
      this.frame = document.createElement('div')
      this.frame.dataset.testid = 'spotify-embed'
      this.frame.dataset.uri = options.uri
      this.frame.style.cssText = 'width:100%;height:152px;background:#1db954'
      element.replaceWith(this.frame)
      setTimeout(() => this.fire('ready', {}), 50)
      this.timer = setInterval(() => { if (this.startedAt !== null) this.update() }, 1000)
    }
    addListener(name, listener) { this.listeners[name] = listener }
    fire(name, data) { this.listeners[name]?.({ data }) }
    current() {
      const played = this.startedAt === null ? 0 : Date.now() - this.startedAt
      return Math.min(this.position + played, DURATION)
    }
    update() {
      this.fire('playback_update', {
        isPaused: this.startedAt === null, isBuffering: false, duration: DURATION,
        position: this.current(), playingURI: this.frame.dataset.uri,
      })
    }
    play() { if (this.startedAt === null) { this.startedAt = Date.now() } this.frame.dataset.state = 'playing'; this.update() }
    resume() { this.play() }
    pause() { this.position = this.current(); this.startedAt = null; this.frame.dataset.state = 'paused'; this.update() }
    seek(seconds) { this.position = seconds * 1000; if (this.startedAt !== null) { this.startedAt = Date.now() } this.update() }
    destroy() { clearInterval(this.timer); this.frame.remove() }
  }
  const api = { createController: (element, options, callback) => callback(new Controller(element, options)) }
  setTimeout(() => window.onSpotifyIframeApiReady?.(api), 0)
})()
`

// A cover for any artwork the providers would send (served locally: tests never reach the internet)
const FAKE_ARTWORK = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#7c3aed"/></svg>`

/**
 * The one Spotify song the fake finds on YouTube (as the backend does with a YouTube key): any other
 * Spotify link comes without matches, as on a server without a key.
 */
export const SPOTIFY_ON_YOUTUBE = 'https://open.spotify.com/track/7tFiyTwD0nx5a1eklYtX2J'
const YOUTUBE_MATCHES = [
  {
    videoId: 'fJ9rUzIMcZQ',
    title: 'Bohemian Rhapsody (Official Video)',
    channel: 'Queen Official',
    durationMs: 359_000,
  },
  {
    videoId: 'XXYlFuWEuKI',
    title: 'Bohemian Rhapsody (Live at Wembley)',
    channel: 'Queen Official',
    durationMs: 362_000,
  },
].map((match) => ({
  ...match,
  url: `https://www.youtube.com/watch?v=${match.videoId}`,
  thumbnailUrl: `https://i.ytimg.com/vi/${match.videoId}/mqdefault.jpg`,
}))

/** What the backend's link lookup says about a link (see MusicLinkResolver.java), as a TrackPreview. */
export function previewOfSongLink(url) {
  const youtube = /^https:\/\/(music|www)\.youtube\.com\/watch\?v=([\w-]{11})/.exec(url)
  if (youtube) {
    const music = youtube[1] === 'music'
    return {
      provider: music ? 'YOUTUBE_MUSIC' : 'YOUTUBE',
      providerId: youtube[2],
      url: `https://${music ? 'music' : 'www'}.youtube.com/watch?v=${youtube[2]}`,
      playable: true,
      title: 'Never Gonna Give You Up',
      artist: 'Rick Astley',
      artworkUrl: `https://i.ytimg.com/vi/${youtube[2]}/hqdefault.jpg`,
    }
  }
  const spotify = /^https:\/\/open\.spotify\.com\/track\/([A-Za-z0-9]{22})/.exec(url)
  if (spotify) {
    return {
      provider: 'SPOTIFY',
      providerId: spotify[1],
      url: `https://open.spotify.com/track/${spotify[1]}`,
      playable: true,
      title: 'Blinding Lights',
      artworkUrl: 'https://image-cdn-ak.spotifycdn.com/image/ab67616d0000',
      ...(url.startsWith(SPOTIFY_ON_YOUTUBE) ? { youtubeMatches: YOUTUBE_MATCHES } : {}),
    }
  }
  if (/^https:\/\/(www\.)?jiosaavn\.com\//.test(url)) {
    return {
      provider: 'JIOSAAVN',
      url,
      playable: false,
      reason:
        "JioSaavn songs can't be played here: JioSaavn does not let other sites play its music.",
    }
  }
  if (/^https:\/\/\S+\.(mp3|m4a|aac|wav|flac|ogg|oga|opus)(\?\S*)?$/i.test(url)) {
    const name = decodeURIComponent(
      new URL(url).pathname
        .split('/')
        .pop()
        .replace(/\.[^.]+$/, ''),
    )
    return { provider: 'DIRECT_URL', url, playable: true, title: name }
  }
  return null
}

const NOT_A_SONG =
  'That link is not a song this room can play. Paste a YouTube, YouTube Music or Spotify song, or a link to an audio file (MP3, M4A, AAC, WAV, FLAC, OGG or Opus).'

// Small chunks, so the 80 kB sample song arrives in several
const SONG_CHUNK_SIZE = 32 * 1024

/** What GET /api/rooms/{code}/preview tells anyone with the code, as the real backend does. */
function previewOf(room) {
  let nowPlaying = null
  if (room.type === 'MUSIC') {
    const song = room.music?.queue.find(({ id }) => id === room.music.currentTrackId)
    if (song?.title) {
      nowPlaying = {
        title: song.title,
        ...(song.artist ? { artist: song.artist } : {}),
        ...(song.artworkUrl ? { artworkUrl: song.artworkUrl } : {}),
        provider: song.source.provider,
      }
    }
  } else if (room.playback?.source?.title) {
    nowPlaying = { title: room.playback.source.title }
  }
  return {
    code: room.code,
    name: room.name,
    type: room.type ?? 'VIDEO',
    hostName: room.hostName,
    participantCount: room.participants.length,
    maxParticipants: room.maxParticipants,
    nowPlaying,
  }
}

const emptyMusic = () => ({
  queue: [],
  currentTrackId: null,
  playing: false,
  positionMs: 0,
  playbackRate: 1,
  updatedAt: 0,
  playbackVersion: 0,
  queueVersion: 0,
})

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
/** The fake server's clock (ahead of the browser's, as a real server's may be). */
export const serverNow = () => Date.now() + SERVER_CLOCK_AHEAD_MS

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

function problem(route, status, detail, extra = {}) {
  return route.fulfill({ status, json: { status, detail, ...extra } })
}

const MUSIC_ROOM = 'This is a music room: it plays songs, not videos'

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
  // What the page did with the music endpoints: 'resolve <url>', 'queue <url>'
  const musicLog = []
  // The music commands the server accepted: [{ kind: 'playback' | 'track' | 'ended' | 'buffering', ...body, userId }]
  const musicCommandLog = []
  // Lyrics by song title, as the backend answers them; and what the page asked for
  const lyricsByTitle = new Map()
  const lyricsLog = []
  let songCount = 0
  // Song uploads in progress and finished (by upload id), and the files they made (by file id)
  const songUploads = new Map()
  const songFiles = new Map()
  // For every chunk that arrived: whether it carried the right SHA-256
  const digestChecks = []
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
    if (room.type === 'MUSIC') {
      return MUSIC_ROOM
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
   * A music room's play, pause, seek, change of song, end of a song or buffering report, with the
   * real backend's rules (MusicService.java). Returns why it is refused, or null (also for a
   * command that rightly changes nothing, which the real backend does not answer either).
   */
  function changeMusic(code, kind, body, userId, { asTheRoom = false } = {}) {
    const room = rooms.get(code)
    const topic = `/topic/rooms/${code}/music`
    const event = (type, extra) => ({
      type,
      roomCode: code,
      actorId: userId,
      timestamp: new Date(serverNow()).toISOString(),
      ...extra,
    })
    if (room.type !== 'MUSIC') {
      return 'This is a video room: it plays videos, not songs'
    }
    if (kind === 'buffering') {
      musicCommandLog.push({ kind, ...body, userId })
      broadcast(code, topic, event('MUSIC_BUFFERING', { buffering: Boolean(body.buffering) }))
      return null
    }
    if (refusal && !asTheRoom) {
      return refusal
    }
    if (room.playbackControl === 'HOST_ONLY' && room.hostId !== userId) {
      return 'Only the host can control the music in this room'
    }
    const before = room.music ?? emptyMusic()
    const older = Number.isInteger(body.version) && body.version < before.playbackVersion
    let change
    let type
    if (kind === 'playback') {
      if (!before.currentTrackId) {
        return 'Add a song first'
      }
      if (body.trackId !== before.currentTrackId) {
        return 'The room moved on to another song.'
      }
      change = { playing: body.playing, positionMs: body.positionMs }
      type =
        before.playing === body.playing ? 'MUSIC_SEEK' : body.playing ? 'MUSIC_PLAY' : 'MUSIC_PAUSE'
    } else if (kind === 'track') {
      if (!before.queue.some(({ id }) => id === body.trackId)) {
        return 'That song is no longer in the queue.'
      }
      const sameSong = body.trackId === before.currentTrackId
      if (sameSong && older) {
        return null // the room went there after the request was made
      }
      change = {
        currentTrackId: body.trackId,
        playing: body.playing ?? before.playing,
        positionMs: 0,
      }
      type = sameSong ? 'MUSIC_SEEK' : 'MUSIC_TRACK_CHANGED'
    } else if (kind === 'ended') {
      if (!before.playing || body.trackId !== before.currentTrackId) {
        return null
      }
      const roomAtMs = before.positionMs + (serverNow() - before.updatedAt) * before.playbackRate
      if (roomAtMs < body.positionMs - 3_000) {
        return null // a player ahead of the room
      }
      const index = before.queue.findIndex(({ id }) => id === before.currentTrackId)
      const following = before.queue[index + 1]
      change = following
        ? { currentTrackId: following.id, playing: true, positionMs: 0 }
        : { playing: false, positionMs: body.positionMs }
      type = following ? 'MUSIC_TRACK_CHANGED' : 'MUSIC_PAUSE'
    } else {
      return 'Not allowed to send to this destination'
    }
    if (older && before.updatedBy !== userId) {
      return 'Someone else changed the music at the same moment.'
    }
    room.music = {
      ...before,
      ...change,
      updatedAt: serverNow(),
      updatedBy: userId,
      playbackVersion: before.playbackVersion + 1,
    }
    if (!asTheRoom) {
      musicCommandLog.push({ kind, ...body, userId })
    }
    // Like the real one: the playback without the queue, which did not change
    const playback = { ...room.music, serverTime: serverNow() }
    delete playback.queue
    broadcast(code, topic, event(type, { playback }))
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
    const now = serverNow()
    // Like the real one: video rooms only have a playback state
    return room.type === 'MUSIC'
      ? { ...room, serverTime: now }
      : {
          ...room,
          type: room.type ?? 'VIDEO',
          playback: { ...room.playback, serverTime: now },
          serverTime: now,
        }
  }

  /**
   * A song upload, like MusicController's: init, chunks (each checked against its Content-Digest,
   * as the real server does), status and cancel. The finished file is served back as it arrived.
   */
  async function songUpload(route, room, [uploadId, part, index]) {
    const request = route.request()
    const method = request.method()
    if (method === 'POST' && uploadId === 'init') {
      const body = request.postDataJSON()
      const extension = body.filename.split('.').pop().toLowerCase()
      if (!['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'oga', 'opus'].includes(extension)) {
        return problem(
          route,
          400,
          'Unsupported file. Upload an MP3, M4A, AAC, WAV, FLAC, OGG or Opus audio file',
        )
      }
      const id = `song-upload-${songUploads.size + 1}`
      const chunkCount = Math.ceil(body.size / SONG_CHUNK_SIZE)
      songUploads.set(id, { ...body, extension, chunks: new Map(), chunkCount, code: room.code })
      musicLog.push(`upload init ${body.filename}`)
      return route.fulfill({ json: { uploadId: id, chunkSize: SONG_CHUNK_SIZE, chunkCount } })
    }
    const upload = songUploads.get(uploadId)
    if (!upload || upload.code !== room.code) {
      return problem(route, 404, 'Upload not found')
    }
    if (method === 'DELETE') {
      songUploads.delete(uploadId)
      musicLog.push('upload cancel')
      return route.fulfill({ status: 204 })
    }
    if (method === 'GET') {
      return route.fulfill({
        json: {
          uploadId,
          size: upload.size,
          chunkSize: SONG_CHUNK_SIZE,
          chunkCount: upload.chunkCount,
          receivedIndexes: [...upload.chunks.keys()],
          complete: Boolean(upload.music),
          ...(upload.music ? { music: upload.music } : {}),
        },
      })
    }
    if (method === 'PUT' && part === 'chunks') {
      const bytes = request.postDataBuffer() ?? Buffer.alloc(0)
      const digest = `sha-256=:${createHash('sha256').update(bytes).digest('base64')}:`
      const sent = request.headers()['content-digest']
      digestChecks.push(sent === digest)
      if (sent && sent !== digest) {
        return problem(route, 400, `Chunk ${index} arrived damaged. Send it again.`, {
          code: 'CHUNK_DIGEST_MISMATCH',
        })
      }
      upload.chunks.set(Number(index), bytes)
      if (upload.chunks.size < upload.chunkCount) {
        return route.fulfill({
          json: { index: Number(index), uploadedChunks: upload.chunks.size, playback: null },
        })
      }
      const file = Buffer.concat(
        [...upload.chunks.entries()].sort(([a], [b]) => a - b).map(([, chunk]) => chunk),
      )
      songCount += 1
      const id = `song-file-${songCount}`
      songFiles.set(id, {
        code: room.code,
        bytes: file,
        contentType: upload.extension === 'wav' ? 'audio/wav' : 'audio/mpeg',
      })
      upload.music = addSong(
        room.code,
        {
          provider: 'UPLOAD',
          url: `/api/rooms/${room.code}/music/file/${id}`,
          playable: true,
          title: upload.title ?? upload.filename.replace(/\.[^.]+$/, ''),
          artist: upload.artist,
          album: upload.album,
          durationMs: upload.durationMs,
        },
        current,
      )
      musicLog.push(`upload done ${upload.filename}`)
      return route.fulfill({
        json: {
          index: Number(index),
          uploadedChunks: upload.chunkCount,
          playback: null,
          music: upload.music,
        },
      })
    }
    return problem(route, 404, 'Not found')
  }

  /** Adds a song (a preview from previewOfSongLink) to a music room and tells the room. */
  function addSong(code, preview, by) {
    const room = rooms.get(code)
    const before = room.music
    songCount += 1
    const track = {
      id: `track-${songCount}`,
      title: preview.title,
      ...(preview.artist ? { artist: preview.artist } : {}),
      ...(preview.album ? { album: preview.album } : {}),
      ...(preview.durationMs ? { durationMs: preview.durationMs } : {}),
      ...(preview.artworkUrl ? { artworkUrl: preview.artworkUrl } : {}),
      source: {
        provider: preview.provider,
        url: preview.url,
        ...(preview.providerId ? { providerId: preview.providerId } : {}),
      },
      addedBy: by.userId,
      addedByName: by.displayName,
      addedAt: new Date().toISOString(),
    }
    const first = before.currentTrackId === null
    room.music = {
      ...before,
      queue: [...before.queue, track],
      queueVersion: before.queueVersion + 1,
      ...(first
        ? {
            currentTrackId: track.id,
            playing: false,
            positionMs: 0,
            updatedAt: serverNow(),
            updatedBy: by.userId,
            playbackVersion: before.playbackVersion + 1,
          }
        : {}),
    }
    const music = { ...room.music, serverTime: serverNow() }
    broadcast(code, `/topic/rooms/${code}/music`, {
      type: first ? 'MUSIC_TRACK_CHANGED' : 'MUSIC_QUEUE_UPDATED',
      roomCode: code,
      actorId: by.userId,
      timestamp: new Date().toISOString(),
      music,
    })
    return music
  }

  /** Tells the room its music changed, as the real backend does. */
  function announceMusic(code, type, actorId) {
    broadcast(code, `/topic/rooms/${code}/music`, {
      type,
      roomCode: code,
      actorId,
      timestamp: new Date().toISOString(),
      music: { ...rooms.get(code).music, serverTime: serverNow() },
    })
    return { ...rooms.get(code).music, serverTime: serverNow() }
  }

  /**
   * Removes a song, with the real backend's rules (MusicService.removeTrack, MusicState
   * .withTrackRemoved). Returns { music } or { refused, status }.
   */
  function removeSong(room, trackId, userId) {
    const before = room.music ?? emptyMusic()
    const index = before.queue.findIndex(({ id }) => id === trackId)
    if (index < 0) {
      return { refused: 'That song is no longer in the queue.', status: 404 }
    }
    const isHost = room.hostId === userId
    if (!isHost && before.queue[index].addedBy !== userId) {
      return { refused: 'Only the host can remove songs that others added', status: 403 }
    }
    const playingNow = trackId === before.currentTrackId
    if (playingNow && !isHost && room.playbackControl === 'HOST_ONLY') {
      return {
        refused: 'Only the host can remove the song that is playing in this room',
        status: 403,
      }
    }
    const queue = before.queue.filter(({ id }) => id !== trackId)
    room.music = { ...before, queue, queueVersion: before.queueVersion + 1 }
    if (playingNow) {
      const next = queue[index] ?? queue[index - 1] ?? null
      room.music = {
        ...room.music,
        currentTrackId: next?.id ?? null,
        playing: Boolean(queue[index]) && before.playing,
        positionMs: 0,
        updatedAt: serverNow(),
        updatedBy: userId,
        playbackVersion: before.playbackVersion + 1,
      }
    }
    return {
      music: announceMusic(
        room.code,
        playingNow ? 'MUSIC_TRACK_CHANGED' : 'MUSIC_QUEUE_UPDATED',
        userId,
      ),
    }
  }

  /** Moves a song after another (or to the top, `after` null), with the real backend's rules. */
  function moveSong(room, trackId, after, userId) {
    if (room.hostId !== userId) {
      return { refused: 'Only the host can change the order of the queue', status: 403 }
    }
    if (trackId === after) {
      return { refused: 'A song cannot go after itself.', status: 400 }
    }
    const before = room.music ?? emptyMusic()
    const moving = before.queue.find(({ id }) => id === trackId)
    if (!moving) {
      return { refused: 'That song is no longer in the queue.', status: 404 }
    }
    if (after !== null && !before.queue.some(({ id }) => id === after)) {
      return {
        refused: 'The queue changed: the song it was to follow is no longer in it.',
        status: 409,
      }
    }
    const queue = before.queue.filter(({ id }) => id !== trackId)
    queue.splice(after === null ? 0 : queue.findIndex(({ id }) => id === after) + 1, 0, moving)
    if (queue.every((track, index) => track === before.queue[index])) {
      return { music: { ...before, serverTime: serverNow() } } // where it is already
    }
    room.music = { ...before, queue, queueVersion: before.queueVersion + 1 }
    return { music: announceMusic(room.code, 'MUSIC_QUEUE_UPDATED', userId) }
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
    if (room.type === 'MUSIC') {
      room.music ??= emptyMusic()
    } else {
      room.playback ??= newPlayback()
    }
    room.chat ??= []
  }

  // The video links tests paste, and YouTube's player API
  await page.route('https://videos.example/**', (route) => {
    const url = route.request().url().split('?')[0] // with or without a query
    if (url === SAMPLE_VIDEO_URL) {
      return fulfillVideo(route, sampleVideo)
    }
    if (url === SAMPLE_AUDIO_URL) {
      return fulfillVideo(route, sampleAudio, 'audio/wav')
    }
    return route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not found' })
  })
  await page.route('https://open.spotify.com/embed/iframe-api/v1', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_SPOTIFY_API }),
  )
  await page.route(/^https:\/\/(i\.ytimg\.com|image-cdn-ak\.spotifycdn\.com)\//, (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: FAKE_ARTWORK }),
  )

  await page.route('https://www.youtube.com/iframe_api', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_YOUTUBE_API }),
  )

  await page.route('**/api/rooms**', async (route) => {
    const request = route.request()
    const [, , , rawCode, action, ...rest] = new URL(request.url()).pathname.split('/')
    const method = request.method()
    requests.push(`${method} ${new URL(request.url()).pathname}`)

    // GET /api/rooms/{code}/music/file/{id}: an uploaded song, public, like the real one
    if (method === 'GET' && action === 'music' && rest[0] === 'file') {
      const song = songFiles.get(rest[1])
      return song && song.code === rawCode
        ? fulfillVideo(route, song.bytes, song.contentType)
        : problem(route, 404, 'Song not found')
    }

    // GET /api/rooms/{code}/video/file/{id}: public, like the real one. The address is the key.
    if (method === 'GET' && action === 'video' && rest[0] === 'file') {
      const upload = uploads.find(({ id, code }) => id === rest[1] && code === rawCode)
      return upload && rooms.get(rawCode)?.playback.source?.url.endsWith(upload.id)
        ? fulfillVideo(route, upload.bytes)
        : problem(route, 404, 'Video not found')
    }

    // GET /api/rooms/{code}/preview: public, like the real one
    if (method === 'GET' && action === 'preview') {
      const room = rooms.get(rawCode?.toUpperCase())
      return room ? route.fulfill({ json: previewOf(room) }) : problem(route, 404, 'Room not found')
    }

    if (!current) {
      return route.fulfill({ status: 401 })
    }

    // POST /api/rooms
    if (!rawCode && method === 'POST') {
      const body = request.postDataJSON()
      const type = body.type ?? 'VIDEO'
      const room = {
        code: 'NEW234',
        name: body.name,
        type,
        hostId: current.userId,
        hostName: current.displayName,
        createdAt: new Date().toISOString(),
        playbackControl: body.playbackControl ?? 'EVERYONE',
        // Who may add songs (music rooms): not given, as whoever controls the music
        ...(type === 'MUSIC'
          ? { queueControl: body.queueControl ?? body.playbackControl ?? 'EVERYONE' }
          : {}),
        maxParticipants: MAX_PARTICIPANTS,
        participants: [participant(current, false)],
        // The host has not connected yet, and has until then to do so
        hostOnline: false,
        hostGraceDeadline: new Date(serverNow() + 30_000).toISOString(),
        playback: type === 'MUSIC' ? undefined : newPlayback(),
        music: type === 'MUSIC' ? emptyMusic() : undefined,
        chat: [],
      }
      rooms.set(room.code, room)
      return route.fulfill({ status: 201, json: asSeenNow(room) })
    }

    const room = rooms.get(rawCode?.toUpperCase())
    if (!room) {
      return problem(route, 404, 'Room not found')
    }
    const isMember = room.participants.some(({ id }) => id === current.userId)

    if (method === 'POST' && action === 'join') {
      // ?type=: a room of the other type is refused, and not joined
      const expected = new URL(request.url()).searchParams.get('type')
      const actual = room.type ?? 'VIDEO'
      if (expected && expected !== actual) {
        return problem(route, 409, `This code belongs to a ${actual.toLowerCase()} room`, {
          code: 'ROOM_TYPE_MISMATCH',
          roomType: actual,
        })
      }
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

    if (action === 'music') {
      if (!isMember) {
        return problem(route, 403, 'Join the room first')
      }
      if (room.type !== 'MUSIC') {
        return problem(route, 409, 'This is a video room: it plays videos, not songs')
      }
      // GET /api/rooms/{code}/music/lyrics/{trackId}: for anyone in the room. The lyrics are the
      // ones the test gave for the song's title (or the title searched for), otherwise none
      if (method === 'GET' && rest[0] === 'lyrics') {
        const track = (room.music?.queue ?? []).find(({ id }) => id === rest[1])
        if (!track) {
          return problem(route, 404, "That song is not in this room's queue")
        }
        const query = new URL(route.request().url()).searchParams
        const asked = {
          trackId: track.id,
          durationMs: query.get('durationMs'),
          title: query.get('title'),
          artist: query.get('artist'),
        }
        lyricsLog.push(asked)
        return route.fulfill({
          json: lyricsByTitle.get(asked.title ?? track.title) ?? { status: 'NOT_FOUND' },
        })
      }
      // DELETE /api/rooms/{code}/music/queue/{trackId}
      if (method === 'DELETE' && rest[0] === 'queue' && rest[1]) {
        musicLog.push(`remove ${rest[1]}`)
        const answer = removeSong(room, rest[1], current.userId)
        return answer.refused
          ? problem(route, answer.status, answer.refused)
          : route.fulfill({ json: answer.music })
      }
      // PUT /api/rooms/{code}/music/queue/{trackId}/position
      if (method === 'PUT' && rest[0] === 'queue' && rest[2] === 'position') {
        const { after = null } = request.postDataJSON() ?? {}
        musicLog.push(`move ${rest[1]} after ${after}`)
        const answer = moveSong(room, rest[1], after, current.userId)
        return answer.refused
          ? problem(route, answer.status, answer.refused)
          : route.fulfill({ json: answer.music })
      }
      const queueControl = room.queueControl ?? room.playbackControl ?? 'EVERYONE'
      if (queueControl === 'HOST_ONLY' && room.hostId !== current.userId) {
        return problem(route, 403, 'Only the host can add songs in this room')
      }
      if (rest[0] === 'upload') {
        return songUpload(route, room, rest.slice(1))
      }
      const { url } = request.postDataJSON() ?? {}
      const preview = previewOfSongLink(url ?? '')
      musicLog.push(`${rest[0]} ${url}`)
      if (!preview) {
        return problem(route, 400, NOT_A_SONG)
      }
      // POST /api/rooms/{code}/music/resolve
      if (method === 'POST' && rest[0] === 'resolve') {
        // The real preview does not include the provider's id
        return route.fulfill({ json: { ...preview, providerId: undefined } })
      }
      // POST /api/rooms/{code}/music/queue
      if (method === 'POST' && rest[0] === 'queue') {
        if (!preview.playable) {
          return problem(route, 400, preview.reason)
        }
        return route.fulfill({ json: addSong(room.code, preview, current) })
      }
      return problem(route, 404, 'Not found')
    }

    if (action === 'video') {
      if (!isMember) {
        return problem(route, 403, 'Join the room first')
      }
      if (room.type === 'MUSIC') {
        return problem(route, 409, MUSIC_ROOM)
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
          // ...and the music room's address with its music as it is
          if (destination === `/app/rooms/${connection.code}/music`) {
            reply(connection, destination, {
              type: 'MUSIC_STATE_SYNC',
              roomCode: connection.code,
              timestamp: new Date(serverNow()).toISOString(),
              music: {
                ...(rooms.get(connection.code).music ?? emptyMusic()),
                serverTime: serverNow(),
              },
            })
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
          const musicCommand = destination.match(
            new RegExp(`^/app/rooms/${connection.code}/music/(playback|track|ended|buffering)$`),
          )
          if (musicCommand) {
            const message = changeMusic(connection.code, musicCommand[1], body, connection.userId)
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
    /** Every call the page made to the music endpoints: 'resolve <url>' or 'queue <url>'. */
    musicLog,
    /** The uploaded song files, by id: { code, bytes, contentType }. */
    songFiles,
    /** For each song chunk that arrived, whether its Content-Digest matched its bytes. */
    digestChecks,
    /** The music commands the page sent and the server accepted: [{ kind, ...body, userId }]. */
    musicCommands: musicCommandLog,
    /** From now on the song called `title` has these lyrics (LyricsResponse: { status, lines?, plain?, source? }). */
    setLyrics(title, lyrics) {
      lyricsByTitle.set(title, lyrics)
    },
    /** Every lyrics lookup the page made: [{ trackId, durationMs, title, artist }] (query values or null). */
    lyricsLookups: lyricsLog,
    /**
     * The room's host does something to the music: `kind` 'playback' ({ trackId, playing, at }
     * in seconds) or 'track' ({ trackId, playing }). Always accepted, and not one of the page's.
     */
    someoneControlsMusic(code, kind, { at, ...body }) {
      const room = rooms.get(code)
      const command = at === undefined ? body : { ...body, positionMs: Math.round(at * 1000) }
      return changeMusic(code, kind, command, room.hostId, { asTheRoom: true })
    },
    /** Where the room's song should be right now, in seconds, by the server's reckoning. */
    expectedMusicPosition(code) {
      const { playing, positionMs, updatedAt, playbackRate } = rooms.get(code).music
      return (positionMs + (playing ? (serverNow() - updatedAt) * playbackRate : 0)) / 1000
    },
    /** Someone else in the room adds a song from a link, and the room is told. */
    someoneAddsSong(code, displayName, url) {
      return addSong(code, previewOfSongLink(url), otherPerson(displayName))
    },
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
  {
    type = 'VIDEO',
    others = [],
    playbackControl = 'EVERYONE',
    queueControl,
    video = null,
    videoTitle,
    playback,
    chat = [],
    music,
  } = {},
) {
  const host = { userId: 'host-ravi', displayName: 'Ravi', guest: false }
  return {
    code,
    type,
    // `music`: a music room's queue and playback, as the backend's room details carry it
    ...(music ? { music } : {}),
    name: type === 'MUSIC' ? "Ravi's music party" : "Ravi's movie night",
    hostId: host.userId,
    hostName: host.displayName,
    createdAt: new Date().toISOString(),
    playbackControl,
    // `queueControl`: who may add songs in a music room (not given: as `playbackControl`)
    ...(type === 'MUSIC' ? { queueControl: queueControl ?? playbackControl } : {}),
    // `chat`: [[name, text], ...] said before the page opens ('Ravi' is the host)
    chat: chat.map(([displayName, text], index) => ({
      id: `00000000-0000-4000-a000-${String(index + 1).padStart(12, '0')}`,
      senderId: displayName === host.displayName ? host.userId : otherPerson(displayName).userId,
      senderName: displayName,
      text,
      sentAt: serverNow() - (chat.length - index) * 60_000,
    })),
    // `playback`: { playing, at, ago } to start with a video that is already playing or moved
    playback:
      type === 'MUSIC'
        ? undefined
        : video
          ? newPlayback(sourceFromUrl(video, videoTitle), 1, playback)
          : newPlayback(),
    maxParticipants: MAX_PARTICIPANTS,
    participants: [
      participant(host),
      ...others.map((displayName) => participant(otherPerson(displayName))),
    ],
    hostOnline: true,
  }
}
