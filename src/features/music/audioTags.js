/*
 * Reads a song's title, artist and album from the tags inside an audio file, before it is
 * uploaded, so the room shows the song by its name. Only the small parts of the file where tags
 * live are read (never the whole file), and nothing is changed: the file is uploaded as it is.
 *
 *   MP3   ID3v2 (2.2, 2.3, 2.4): TIT2 / TPE1 / TALB (TT2 / TP1 / TAL)
 *   FLAC  the VORBIS_COMMENT block: TITLE / ARTIST / ALBUM
 *   OGG   Vorbis or Opus comment header: the same names
 *   M4A   moov > udta > meta > ilst: ©nam / ©ART / ©alb
 *   WAV   the LIST INFO chunk: INAM / IART / IPRD
 *
 * Tags are whatever the file says: shown, never trusted. Anything unreadable gives {}.
 */

const ID3_MAX_BYTES = 1024 * 1024 // tags come first; pictures (which can be large) are skipped
const OGG_HEAD_BYTES = 128 * 1024
const MP4_MOOV_MAX_BYTES = 4 * 1024 * 1024
const MAX_STEPS = 64

const ascii = (bytes, from, to) => String.fromCharCode(...bytes.subarray(from, to))
const startsWith = (bytes, text) =>
  bytes.length >= text.length && ascii(bytes, 0, text.length) === text

async function read(file, start, end) {
  return new Uint8Array(await file.slice(start, Math.min(end, file.size)).arrayBuffer())
}

const clean = (text) => {
  const value = text?.replace(/\0[\s\S]*$/, '').trim() // a NUL ends the (first) value
  return value ? value.slice(0, 200) : undefined
}

function decode(bytes, encoding = 'utf-8') {
  try {
    return new TextDecoder(encoding).decode(bytes)
  } catch {
    return ''
  }
}

const be32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0
const le32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0
const synchsafe = (b, i) => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3]

// ---- MP3: ID3v2 ---------------------------------------------------------------------------------

const ID3_FRAMES = {
  TIT2: 'title',
  TPE1: 'artist',
  TALB: 'album',
  TT2: 'title',
  TP1: 'artist',
  TAL: 'album',
}

function id3Text(bytes) {
  const encoding = bytes[0]
  const text = bytes.subarray(1)
  switch (encoding) {
    case 0:
      return decode(text, 'iso-8859-1')
    case 1: // UTF-16 with a byte order mark
      return text[0] === 0xfe && text[1] === 0xff
        ? decode(text.subarray(2), 'utf-16be')
        : decode(text.subarray(text[0] === 0xff ? 2 : 0), 'utf-16le')
    case 2:
      return decode(text, 'utf-16be')
    default:
      return decode(text, 'utf-8')
  }
}

async function readId3(file, head) {
  const major = head[3]
  const flags = head[5]
  const size = synchsafe(head, 6)
  const tag = await read(file, 10, 10 + Math.min(size, ID3_MAX_BYTES))
  let at = 0
  if (flags & 0x40) {
    // An extended header to skip: its size counts itself in 2.4, not in 2.3
    at = major === 4 ? synchsafe(tag, 0) : be32(tag, 0) + 4
  }
  const v22 = major === 2
  const idLength = v22 ? 3 : 4
  const headerLength = v22 ? 6 : 10
  const found = {}
  for (let steps = 0; steps < 512 && at + headerLength <= tag.length; steps += 1) {
    const id = ascii(tag, at, at + idLength)
    if (!/^[A-Z0-9]+$/.test(id)) {
      break // padding
    }
    let frameSize
    if (v22) {
      frameSize = (tag[at + 3] << 16) | (tag[at + 4] << 8) | tag[at + 5]
    } else {
      frameSize = major === 4 ? synchsafe(tag, at + 4) : be32(tag, at + 4)
    }
    const body = tag.subarray(at + headerLength, at + headerLength + frameSize)
    const field = ID3_FRAMES[id]
    if (field && !found[field] && body.length > 1) {
      found[field] = clean(id3Text(body))
    }
    at += headerLength + frameSize
  }
  return found
}

// ---- FLAC and OGG: Vorbis comments ----------------------------------------------------------------

const VORBIS_FIELDS = { TITLE: 'title', ARTIST: 'artist', ALBUM: 'album' }

/** A Vorbis comment block, from its vendor length on. */
function vorbisComment(bytes, start = 0) {
  const found = {}
  let at = start
  const vendor = le32(bytes, at)
  at += 4 + vendor
  const count = le32(bytes, at)
  at += 4
  for (let i = 0; i < Math.min(count, 1000) && at + 4 <= bytes.length; i += 1) {
    const length = le32(bytes, at)
    at += 4
    const entry = decode(bytes.subarray(at, at + length))
    at += length
    const equals = entry.indexOf('=')
    const field = VORBIS_FIELDS[entry.slice(0, equals).toUpperCase()]
    if (field && !found[field]) {
      found[field] = clean(entry.slice(equals + 1))
    }
  }
  return found
}

async function readFlac(file) {
  let at = 4 // after "fLaC"
  for (let steps = 0; steps < MAX_STEPS && at + 4 <= file.size; steps += 1) {
    const header = await read(file, at, at + 4)
    const last = header[0] & 0x80
    const type = header[0] & 0x7f
    const length = (header[1] << 16) | (header[2] << 8) | header[3]
    if (type === 4) {
      return vorbisComment(await read(file, at + 4, at + 4 + length))
    }
    if (last) {
      break
    }
    at += 4 + length
  }
  return {}
}

/** The first packets of an Ogg stream, put back together from its pages. */
function oggPackets(bytes, wanted) {
  const packets = []
  let current = []
  let at = 0
  while (
    packets.length < wanted &&
    at + 27 <= bytes.length &&
    startsWith(bytes.subarray(at), 'OggS')
  ) {
    const segments = bytes[at + 26]
    const table = bytes.subarray(at + 27, at + 27 + segments)
    let data = at + 27 + segments
    for (const length of table) {
      current.push(bytes.subarray(data, data + length))
      data += length
      if (length < 255) {
        // the end of a packet
        const size = current.reduce((sum, part) => sum + part.length, 0)
        const packet = new Uint8Array(size)
        let offset = 0
        current.forEach((part) => {
          packet.set(part, offset)
          offset += part.length
        })
        packets.push(packet)
        current = []
      }
    }
    at = data
  }
  return packets
}

async function readOgg(file) {
  const packets = oggPackets(await read(file, 0, OGG_HEAD_BYTES), 2)
  const comment = packets[1]
  if (!comment) {
    return {}
  }
  if (comment[0] === 3 && ascii(comment, 1, 7) === 'vorbis') {
    return vorbisComment(comment, 7)
  }
  if (ascii(comment, 0, 8) === 'OpusTags') {
    return vorbisComment(comment, 8)
  }
  return {}
}

// ---- M4A: MP4 boxes ----------------------------------------------------------------------------------

const MP4_FIELDS = { '©nam': 'title', '©ART': 'artist', '©alb': 'album' }

/** The boxes inside `bytes` from `start`: [{ type, start (of contents), end }]. */
function boxes(bytes, start = 0, end = bytes.length) {
  const found = []
  let at = start
  while (at + 8 <= end && found.length < 256) {
    const size = be32(bytes, at)
    const type = decode(bytes.subarray(at + 4, at + 8), 'iso-8859-1')
    if (size < 8 || at + size > end) {
      break
    }
    found.push({ type, start: at + 8, end: at + size })
    at += size
  }
  return found
}

const child = (bytes, box, type) => boxes(bytes, box.start, box.end).find((b) => b.type === type)

async function readMp4(file) {
  // Find the moov box among the top-level boxes (it can come after the audio, at the end)
  let at = 0
  for (let steps = 0; steps < MAX_STEPS && at + 8 <= file.size; steps += 1) {
    const header = await read(file, at, at + 16)
    let size = be32(header, 0)
    const type = ascii(header, 4, 8)
    if (size === 1) {
      size = be32(header, 8) * 2 ** 32 + be32(header, 12) // a 64-bit size
    } else if (size === 0) {
      size = file.size - at
    }
    if (size < 8) {
      break
    }
    if (type === 'moov') {
      const moov = await read(file, at, at + Math.min(size, MP4_MOOV_MAX_BYTES))
      return mp4Tags(moov, { start: 8, end: moov.length })
    }
    at += size
  }
  return {}
}

function mp4Tags(bytes, moov) {
  const udta = child(bytes, moov, 'udta')
  const meta = (udta && child(bytes, udta, 'meta')) ?? child(bytes, moov, 'meta')
  if (!meta) {
    return {}
  }
  // An iTunes meta box is a "full box": version and flags (4 bytes of zeros) come first
  const fullBox = be32(bytes, meta.start) === 0
  const contents = { start: meta.start + (fullBox ? 4 : 0), end: meta.end }
  const ilst = child(bytes, contents, 'ilst')
  if (!ilst) {
    return {}
  }
  const found = {}
  for (const item of boxes(bytes, ilst.start, ilst.end)) {
    const field = MP4_FIELDS[item.type]
    const data = field && child(bytes, item, 'data')
    if (data && !found[field]) {
      // type indicator (4 bytes) and locale (4 bytes), then the text
      found[field] = clean(decode(bytes.subarray(data.start + 8, data.end)))
    }
  }
  return found
}

// ---- WAV: RIFF LIST INFO ------------------------------------------------------------------------------

const INFO_FIELDS = { INAM: 'title', IART: 'artist', IPRD: 'album' }

async function readWav(file) {
  let at = 12 // after "RIFF", the size and "WAVE"
  for (let steps = 0; steps < MAX_STEPS && at + 8 <= file.size; steps += 1) {
    const header = await read(file, at, at + 12)
    const id = ascii(header, 0, 4)
    const size = le32(header, 4)
    if (id === 'LIST' && ascii(header, 8, 12) === 'INFO') {
      const list = await read(file, at + 12, at + 8 + size)
      const found = {}
      let inner = 0
      while (inner + 8 <= list.length) {
        const field = INFO_FIELDS[ascii(list, inner, inner + 4)]
        const length = le32(list, inner + 4)
        if (field && !found[field]) {
          found[field] = clean(decode(list.subarray(inner + 8, inner + 8 + length)))
        }
        inner += 8 + length + (length % 2) // chunks are padded to an even length
      }
      return found
    }
    at += 8 + size + (size % 2)
  }
  return {}
}

// ---------------------------------------------------------------------------------------------------

/** The title, artist and album the file's tags give, as far as they do: { title?, artist?, album? }. */
export async function readAudioTags(file) {
  try {
    const head = await read(file, 0, 12)
    let tags = {}
    if (startsWith(head, 'ID3')) {
      tags = await readId3(file, await read(file, 0, 10))
    } else if (startsWith(head, 'fLaC')) {
      tags = await readFlac(file)
    } else if (startsWith(head, 'OggS')) {
      tags = await readOgg(file)
    } else if (head.length >= 8 && ascii(head, 4, 8) === 'ftyp') {
      tags = await readMp4(file)
    } else if (startsWith(head, 'RIFF') && ascii(head, 8, 12) === 'WAVE') {
      tags = await readWav(file)
    }
    return Object.fromEntries(Object.entries(tags).filter(([, value]) => value))
  } catch {
    return {}
  }
}
