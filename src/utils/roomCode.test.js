import { describe, expect, it } from 'vitest'
import { normalizeRoomCode } from './roomCode'

describe('normalizeRoomCode', () => {
  it.each([
    ['7A4GLQ', '7A4GLQ'],
    ['7a4glq', '7A4GLQ'],
    ['  7a4 glq ', '7A4GLQ'],
    ['abc234', 'ABC234'],
  ])('accepts %j as %s', (typed, expected) => {
    expect(normalizeRoomCode(typed)).toBe(expected)
  })

  it.each(['', 'abc', 'abc2345', 'abc-23', '../../x', 'new', null, undefined])(
    'rejects %j',
    (typed) => {
      expect(normalizeRoomCode(typed)).toBeNull()
    },
  )
})
