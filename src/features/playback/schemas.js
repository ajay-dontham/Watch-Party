import { z } from 'zod'
import { UPLOAD_EXTENSIONS, UPLOAD_MAX_BYTES, UPLOAD_MAX_LABEL } from '@/constants/video'

// These mirror the backend's validation (SetVideoRequest, VideoSource, VideoFileFormat).

const title = z.string().trim().max(200, 'Use 200 characters or fewer')

export const videoLinkSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, 'Paste a video link')
    .max(2048, 'That link is too long')
    .regex(/^https?:\/\/\S+$/i, 'Enter a link that starts with http:// or https://'),
  title,
})

/** Why a file cannot be uploaded, or null when it can. */
export function uploadProblem(file) {
  const extension = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : ''
  if (!UPLOAD_EXTENSIONS.includes(extension)) {
    return `Choose a video file: ${UPLOAD_EXTENSIONS.map((e) => e.toUpperCase()).join(', ')}.`
  }
  if (file.size === 0) {
    return 'That file is empty.'
  }
  if (file.size > UPLOAD_MAX_BYTES) {
    return `That file is too large. The limit is ${UPLOAD_MAX_LABEL}.`
  }
  return null
}
