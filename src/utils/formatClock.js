const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

/** The time of day of a moment (epoch milliseconds), the way the viewer's own region writes it. */
export function formatClock(epochMs) {
  return clock.format(new Date(epochMs))
}
