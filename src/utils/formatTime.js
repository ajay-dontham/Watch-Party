function wholeSeconds(totalSeconds) {
  return Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0
}

/**
 * Seconds as a clock time: 75 -> "1:15", 3725 -> "1:02:05".
 * With `withHours`, the hours are always shown, so a current time can match its duration's width.
 */
export function formatTime(totalSeconds, { withHours = false } = {}) {
  const seconds = wholeSeconds(totalSeconds)
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = String(seconds % 60).padStart(2, '0')

  return hours > 0 || withHours
    ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}`
    : `${minutes}:${rest}`
}

/** The same time in words, for screen readers: 75 -> "1 minute 15 seconds". */
export function describeTime(totalSeconds) {
  const seconds = wholeSeconds(totalSeconds)
  const parts = [
    [Math.floor(seconds / 3600), 'hour'],
    [Math.floor((seconds % 3600) / 60), 'minute'],
    [seconds % 60, 'second'],
  ]
    .filter(([amount]) => amount > 0)
    .map(([amount, unit]) => `${amount} ${unit}${amount === 1 ? '' : 's'}`)

  return parts.length > 0 ? parts.join(' ') : '0 seconds'
}

/**
 * How long something still takes, roughly: 20 -> "about 20 seconds", 150 -> "about 3 minutes",
 * 5400 -> "about 1 hour 30 minutes". For estimates, so seconds are rounded to tens, minutes up.
 */
export function formatRemaining(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) {
    return null
  }
  if (totalSeconds < 60) {
    const seconds = Math.max(10, Math.ceil(totalSeconds / 10) * 10)
    return seconds >= 60 ? 'about 1 minute' : `about ${seconds} seconds`
  }
  const minutes = Math.ceil(totalSeconds / 60)
  if (minutes < 60) {
    return `about ${minutes} minute${minutes === 1 ? '' : 's'}`
  }
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return `about ${hours} hour${hours === 1 ? '' : 's'}${rest ? ` ${rest} minute${rest === 1 ? '' : 's'}` : ''}`
}
