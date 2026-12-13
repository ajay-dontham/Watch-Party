import { API_BASE_URL } from '@/constants/config'

/*
 * The video a room watches, as the backend describes it (see VideoSource.java):
 *   { type: 'DIRECT_URL', url, title? }             a file or stream the browser plays itself
 *   { type: 'YOUTUBE',    url, videoId, title? }    played with the YouTube IFrame Player API
 *   { type: 'UPLOAD',     url, title? }             a file on this backend; `url` is a path on it
 *
 * The server never re-encodes anything: links play straight from their origin and uploads are
 * served back byte for byte, so each viewer gets the original picture and sound.
 */

/** Which player implementation plays a source. */
export const PLAYER_KIND = {
  /** The browser's own <video> element: mp4, webm and whatever else this browser supports. */
  html5: 'html5',
  /** An HLS stream (.m3u8), through hls.js where the browser cannot play HLS itself. */
  hls: 'hls',
  youtube: 'youtube',
}

function isHlsUrl(url) {
  try {
    return new URL(url).pathname.toLowerCase().endsWith('.m3u8')
  } catch {
    return false
  }
}

/**
 * What a player needs to play a backend source: { kind, url?, videoId?, title, key }.
 * `key` changes exactly when a different video must be loaded. Returns null without a source.
 */
export function resolveSource(source) {
  if (!source) {
    return null
  }
  const title = source.title ?? null

  switch (source.type) {
    case 'YOUTUBE':
      return {
        kind: PLAYER_KIND.youtube,
        videoId: source.videoId,
        title,
        key: `youtube:${source.videoId}`,
      }
    case 'UPLOAD': {
      // The backend hands out a path; the long random id inside it is the key to the file
      const url = `${API_BASE_URL}${source.url}`
      return { kind: PLAYER_KIND.html5, url, title, key: `upload:${url}` }
    }
    case 'DIRECT_URL':
    default: {
      const kind = isHlsUrl(source.url) ? PLAYER_KIND.hls : PLAYER_KIND.html5
      return { kind, url: source.url, title, key: `${kind}:${source.url}` }
    }
  }
}

/**
 * What to call a video: its title, or, without one, where it comes from ("YouTube video", "Video
 * from cdn.example.com"). The backend finds a title for most links; a stream named only by its
 * playlist ("master.m3u8"), or a video chosen before it did, may still have none.
 */
export function videoName(source) {
  if (source?.title) {
    return source.title
  }
  switch (source?.type) {
    case 'YOUTUBE':
      return 'YouTube video'
    case 'UPLOAD':
      return 'Uploaded video'
    default:
      try {
        return `Video from ${new URL(source.url).hostname.replace(/^www\./, '')}`
      } catch {
        return 'Video'
      }
  }
}
