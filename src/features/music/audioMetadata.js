import { AUDIO_MIME_TYPES, extensionOf } from '@/constants/music'
import { readAudioTags } from '@/features/music/audioTags'

const DURATION_TIMEOUT_MS = 10_000

/**
 * How long a song is, and whether this browser can play it, from the browser's own decoder: an
 * <audio> element reads the file's start from memory (nothing is uploaded or decoded in full).
 * Resolves with { durationMs, playable }: durationMs null when unknown; playable false when this
 * browser cannot read the file (others in the room may still be able to).
 */
export function probeAudio(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const audio = document.createElement('audio')
    let done = false
    const finish = (result) => {
      if (done) {
        return
      }
      done = true
      clearTimeout(timer)
      audio.removeAttribute('src')
      URL.revokeObjectURL(url)
      resolve(result)
    }
    const timer = setTimeout(
      () => finish({ durationMs: null, playable: null }),
      DURATION_TIMEOUT_MS,
    )
    audio.preload = 'metadata'
    audio.addEventListener('loadedmetadata', () => {
      const seconds = audio.duration
      finish({
        durationMs: Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : null,
        playable: true,
      })
    })
    audio.addEventListener('error', () => finish({ durationMs: null, playable: false }))
    audio.src = url
  })
}

/** Whether this browser says it plays this kind of file at all ('' means no). */
export function browserPlays(file) {
  const type = AUDIO_MIME_TYPES[extensionOf(file.name)]
  return Boolean(type && document.createElement('audio').canPlayType(type))
}

/**
 * What can be known about a song before uploading it: its tags (title, artist, album), its length
 * and whether this browser can play it. Nothing about the file is changed.
 */
export async function readAudioMetadata(file) {
  const [tags, probe] = await Promise.all([readAudioTags(file), probeAudio(file)])
  return { ...tags, durationMs: probe.durationMs, playableHere: probe.playable }
}
