import { describe, expect, it } from 'vitest'
import { readAudioTags } from './audioTags'

// Each test builds a real file of its kind, byte by byte, as the format's specification lays it out.

const latin1 = (text) => Uint8Array.from(text, (char) => char.charCodeAt(0))
const utf8 = (text) => new TextEncoder().encode(text)
const concat = (...parts) => {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  parts.forEach((part) => {
    all.set(part, at)
    at += part.length
  })
  return all
}
const be32 = (n) => Uint8Array.of(n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255)
const le32 = (n) => Uint8Array.of(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24)
const synchsafe = (n) => Uint8Array.of((n >>> 21) & 127, (n >>> 14) & 127, (n >>> 7) & 127, n & 127)
const fileOf = (bytes, name) => new File([bytes], name)

// ---- ID3v2 --------------------------------------------------------------------------------------

function id3Frame(major, id, encoding, text) {
  const body = concat(Uint8Array.of(encoding), text)
  const size = major === 4 ? synchsafe(body.length) : be32(body.length)
  return concat(latin1(id), size, Uint8Array.of(0, 0), body)
}

function id3(major, frames, audio = new Uint8Array(64).fill(0xff)) {
  const tag = concat(...frames, new Uint8Array(32)) // and some padding
  return concat(latin1('ID3'), Uint8Array.of(major, 0, 0), synchsafe(tag.length), tag, audio)
}

/** UTF-16 little-endian text after a byte order mark. */
const utf16WithBom = (text) => {
  const bytes = [0xff, 0xfe]
  for (const char of text) {
    const code = char.charCodeAt(0)
    bytes.push(code & 255, code >>> 8)
  }
  return Uint8Array.from(bytes)
}

describe('MP3 (ID3v2)', () => {
  it('reads title, artist and album in every text encoding of ID3v2.3', async () => {
    const file = fileOf(
      id3(3, [
        id3Frame(3, 'TIT2', 0, latin1('Café del Mar')), // ISO-8859-1
        id3Frame(3, 'TPE1', 1, utf16WithBom('Energy 52')), // UTF-16 with a BOM
        id3Frame(3, 'TALB', 0, latin1('Classics\u0000')), // a terminating NUL
        id3Frame(3, 'COMM', 0, latin1('engnot this')),
      ]),
      'song.mp3',
    )

    expect(await readAudioTags(file)).toEqual({
      title: 'Café del Mar',
      artist: 'Energy 52',
      album: 'Classics',
    })
  })

  it('reads ID3v2.4 (sizes in synchsafe integers, UTF-8 text)', async () => {
    const file = fileOf(
      id3(4, [
        id3Frame(4, 'TIT2', 3, utf8('गीत')), // Devanagari
        id3Frame(4, 'TPE1', 3, utf8('A. R. Rahman')),
      ]),
      'song.mp3',
    )

    expect(await readAudioTags(file)).toEqual({ title: 'गीत', artist: 'A. R. Rahman' })
  })

  it('reads the three-letter frames of ID3v2.2', async () => {
    const frame = (id, text) => {
      const body = concat(Uint8Array.of(0), latin1(text))
      return concat(latin1(id), Uint8Array.of(0, 0, body.length), body)
    }
    const file = fileOf(id3(2, [frame('TT2', 'Old song'), frame('TP1', 'Old band')]), 'song.mp3')

    expect(await readAudioTags(file)).toEqual({ title: 'Old song', artist: 'Old band' })
  })
})

// ---- Vorbis comments ------------------------------------------------------------------------------

function vorbisComment(entries) {
  const vendor = utf8('test vendor')
  return concat(
    le32(vendor.length),
    vendor,
    le32(entries.length),
    ...entries.map((entry) => concat(le32(utf8(entry).length), utf8(entry))),
  )
}

describe('FLAC', () => {
  it('finds the comment block among the other metadata blocks', async () => {
    const block = (type, body, last = false) =>
      concat(
        Uint8Array.of(
          (last ? 0x80 : 0) | type,
          body.length >> 16,
          (body.length >> 8) & 255,
          body.length & 255,
        ),
        body,
      )
    const comment = vorbisComment([
      'title=Strobe',
      'ARTIST=deadmau5',
      'Album=For Lack of a Better Name',
      'GENRE=House',
    ])
    const file = fileOf(
      concat(
        latin1('fLaC'),
        block(0, new Uint8Array(34)), // STREAMINFO
        block(1, new Uint8Array(4096)), // PADDING
        block(4, comment, true), // VORBIS_COMMENT
        new Uint8Array(100),
      ),
      'song.flac',
    )

    expect(await readAudioTags(file)).toEqual({
      title: 'Strobe',
      artist: 'deadmau5',
      album: 'For Lack of a Better Name',
    })
  })
})

describe('OGG', () => {
  /** One Ogg page holding whole packets. */
  function page(sequence, packets) {
    const table = []
    packets.forEach((packet) => {
      let left = packet.length
      while (left >= 255) {
        table.push(255)
        left -= 255
      }
      table.push(left)
    })
    return concat(
      latin1('OggS'),
      Uint8Array.of(0, sequence === 0 ? 2 : 0),
      new Uint8Array(8), // granule position
      le32(1), // stream serial
      le32(sequence),
      new Uint8Array(4), // checksum (not checked)
      Uint8Array.of(table.length),
      Uint8Array.from(table),
      ...packets,
    )
  }

  it('reads an Opus file’s tags', async () => {
    const tags = concat(latin1('OpusTags'), vorbisComment(['TITLE=Lullaby', 'ARTIST=Sleepy Band']))
    const file = fileOf(
      concat(
        page(0, [concat(latin1('OpusHead'), new Uint8Array(11))]),
        page(1, [tags]),
        new Uint8Array(500),
      ),
      'song.opus',
    )

    expect(await readAudioTags(file)).toEqual({ title: 'Lullaby', artist: 'Sleepy Band' })
  })

  it('reads an Ogg Vorbis file’s tags, also from a comment longer than one segment', async () => {
    const long = `ALBUM=${'Long album name '.repeat(30).trim()}`
    const comment = concat(
      Uint8Array.of(3),
      latin1('vorbis'),
      vorbisComment(['TITLE=Waves', long]),
      Uint8Array.of(1),
    )
    const file = fileOf(
      concat(
        page(0, [concat(Uint8Array.of(1), latin1('vorbis'), new Uint8Array(23))]),
        page(1, [comment]),
      ),
      'song.ogg',
    )

    const tags = await readAudioTags(file)
    expect(tags.title).toBe('Waves')
    expect(tags.album).toHaveLength(200) // kept to a sensible length
  })
})

// ---- MP4 ----------------------------------------------------------------------------------------

describe('M4A', () => {
  const box = (type, ...children) => {
    const body = concat(...children)
    return concat(be32(8 + body.length), latin1(type), body)
  }
  const item = (type, text) => box(type, box('data', be32(1), be32(0), utf8(text))) // UTF-8 text, default locale

  it('finds the tags in the movie box, also when it comes after the audio', async () => {
    const ilst = box(
      'ilst',
      item('©nam', 'Get Lucky'),
      item('©ART', 'Daft Punk'),
      item('©alb', 'Random Access Memories'),
    )
    const meta = box('meta', new Uint8Array(4), box('hdlr', new Uint8Array(25)), ilst)
    const file = fileOf(
      concat(
        box('ftyp', latin1('M4A '), new Uint8Array(4), latin1('M4A mp42isom')),
        box('mdat', new Uint8Array(200_000)), // the audio, before the tags
        box('moov', box('mvhd', new Uint8Array(100)), box('udta', meta)),
      ),
      'song.m4a',
    )

    expect(await readAudioTags(file)).toEqual({
      title: 'Get Lucky',
      artist: 'Daft Punk',
      album: 'Random Access Memories',
    })
  })
})

// ---- WAV ----------------------------------------------------------------------------------------

describe('WAV', () => {
  const chunk = (id, body) =>
    concat(
      latin1(id),
      le32(body.length),
      body,
      body.length % 2 ? new Uint8Array(1) : new Uint8Array(0),
    )

  it('reads the INFO list, also after the audio', async () => {
    const info = concat(
      latin1('INFO'),
      chunk('INAM', latin1('Field recording\u0000')),
      chunk('IART', latin1('Gita\u0000')),
      chunk('IPRD', latin1('Holidays')),
    )
    const body = concat(
      latin1('WAVE'),
      chunk('fmt ', new Uint8Array(16)),
      chunk('data', new Uint8Array(10_001)),
      chunk('LIST', info),
    )
    const file = fileOf(concat(latin1('RIFF'), le32(body.length), body), 'song.wav')

    expect(await readAudioTags(file)).toEqual({
      title: 'Field recording',
      artist: 'Gita',
      album: 'Holidays',
    })
  })
})

describe('anything else', () => {
  it('gives nothing for a file without tags, or that is not audio at all', async () => {
    expect(await readAudioTags(fileOf(Uint8Array.of(0xff, 0xfb, 0x90, 0x64), 'song.mp3'))).toEqual(
      {},
    )
    expect(await readAudioTags(fileOf(latin1('<!doctype html>'), 'song.mp3'))).toEqual({})
    expect(await readAudioTags(fileOf(new Uint8Array(0), 'empty.mp3'))).toEqual({})
  })

  it('gives nothing, and does not fail, for a damaged tag', async () => {
    const broken = concat(
      latin1('ID3'),
      Uint8Array.of(3, 0, 0),
      synchsafe(1_000_000),
      latin1('TIT2'),
      be32(999_999),
    )
    expect(await readAudioTags(fileOf(broken, 'song.mp3'))).toEqual({})
  })
})
