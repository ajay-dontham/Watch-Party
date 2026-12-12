// What the backend accepts for an uploaded song (see AudioFileFormat.java and
// app.music.max-upload-bytes). Checked here first so people hear about a problem before waiting
// for an upload; the backend checks again, including the file's real content.

export const AUDIO_UPLOAD_EXTENSIONS = ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'oga', 'opus']

export const AUDIO_UPLOAD_MAX_BYTES = 500 * 1024 * 1024
export const AUDIO_UPLOAD_MAX_LABEL = '500 MB'

/** For <input type="file" accept>. */
export const AUDIO_UPLOAD_ACCEPT = AUDIO_UPLOAD_EXTENSIONS.map((extension) => `.${extension}`).join(
  ',',
)

/** What each kind of file is, for asking the browser whether it can play it. */
export const AUDIO_MIME_TYPES = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg; codecs=opus',
}

export const extensionOf = (name) => (name.includes('.') ? name.split('.').pop().toLowerCase() : '')

/** Why a file cannot be uploaded as a song, or null when it can. */
export function audioUploadProblem(file) {
  if (!AUDIO_UPLOAD_EXTENSIONS.includes(extensionOf(file.name))) {
    return 'Choose an audio file: MP3, M4A, AAC, WAV, FLAC, OGG or Opus.'
  }
  if (file.size === 0) {
    return 'That file is empty.'
  }
  if (file.size > AUDIO_UPLOAD_MAX_BYTES) {
    return `That file is too large. The limit is ${AUDIO_UPLOAD_MAX_LABEL}.`
  }
  return null
}
