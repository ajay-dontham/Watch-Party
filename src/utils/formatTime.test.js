import { describe, expect, it } from 'vitest'
import { describeTime, formatTime } from './formatTime'

describe('formatTime', () => {
  it.each([
    [0, '0:00'],
    [9.9, '0:09'],
    [75, '1:15'],
    [600, '10:00'],
    [3599, '59:59'],
    [3600, '1:00:00'],
    [3725, '1:02:05'],
    [36_000, '10:00:00'],
  ])('shows %s seconds as %s', (seconds, text) => {
    expect(formatTime(seconds)).toBe(text)
  })

  it('can always show the hours, to line up with a long duration', () => {
    expect(formatTime(75, { withHours: true })).toBe('0:01:15')
  })

  it.each([NaN, Infinity, -5, undefined])('treats %s as zero', (value) => {
    expect(formatTime(value)).toBe('0:00')
  })
})

describe('describeTime', () => {
  it.each([
    [0, '0 seconds'],
    [1, '1 second'],
    [75, '1 minute 15 seconds'],
    [120, '2 minutes'],
    [3600, '1 hour'],
    [3725, '1 hour 2 minutes 5 seconds'],
  ])('says %s seconds as "%s"', (seconds, text) => {
    expect(describeTime(seconds)).toBe(text)
  })
})
