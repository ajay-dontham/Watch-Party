// What the backend accepts for an uploaded video (see VideoFileFormat.java and
// spring.servlet.multipart.max-file-size). Checked here first so people hear about a problem
// before waiting for an upload; the backend checks again, including the file's real content.

export const UPLOAD_EXTENSIONS = ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'ogv']

export const UPLOAD_MAX_BYTES = 2 * 1024 * 1024 * 1024
export const UPLOAD_MAX_LABEL = '2 GB'

/** For <input type="file" accept>. */
export const UPLOAD_ACCEPT = UPLOAD_EXTENSIONS.map((extension) => `.${extension}`).join(',')

/**
 * Videos bigger than this are sent as several chunks (see the backend's
 * {@code app.upload.chunk-size}) instead of one big request; the server assembles them.
 */
export const UPLOAD_CHUNK_THRESHOLD_BYTES = 8 * 1024 * 1024
