import { describe, expect, it } from 'vitest'
import { formatClock } from './formatClock'

// The exact text depends on the region and time zone of the machine: 10:05, 10.05, 10:05 AM...

describe('formatClock', () => {
  it('shows the hour and the minute of a moment', () => {
    const quarterPastThree = new Date(2026, 11, 1, 15, 5).getTime()

    const text = formatClock(quarterPastThree)

    expect(text).toMatch(/^(15|3|03)[:.]05/)
    expect(text).not.toMatch(/\d{4}/) // no date
  })

  it('pads the minute', () => {
    expect(formatClock(new Date(2026, 11, 1, 9, 0).getTime())).toMatch(/[:.]00/)
  })
})
