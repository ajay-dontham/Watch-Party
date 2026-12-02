import { vi } from 'vitest'

/*
 * jsdom has a <video> element but no media engine: play(), pause() and load() are not
 * implemented, and nothing ever loads. These helpers stand in for the engine, so tests can say
 * "the browser loaded the metadata", "playback started" and so on.
 */

/** Replaces the unimplemented methods. Call in beforeEach (mocks are restored between tests). */
export function stubMediaMethods() {
  return {
    play: vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(),
    pause: vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {}),
    load: vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {}),
  }
}

/** Sets read-only properties of a media element (duration, paused, ended, error, buffered...). */
export function setMedia(video, properties) {
  for (const [name, value] of Object.entries(properties)) {
    Object.defineProperty(video, name, { configurable: true, writable: true, value })
  }
}

/** A TimeRanges-like object: bufferedRanges([0, 30], [60, 90]). */
export function bufferedRanges(...ranges) {
  return {
    length: ranges.length,
    start: (index) => ranges[index][0],
    end: (index) => ranges[index][1],
  }
}

/** The element fires an event, as the browser would. */
export function fire(video, type) {
  video.dispatchEvent(new Event(type))
}
