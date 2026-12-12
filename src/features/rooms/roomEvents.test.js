import { describe, expect, it } from 'vitest'
import {
  applyParticipantEvent,
  hostAwayFromRoom,
  hostGraceMs,
  isParticipantEvent,
} from './roomEvents'

const asha = { id: 'user-1', displayName: 'Asha', guest: false, joinedAt: '2026-12-01T10:00:00Z' }
const gita = { id: 'guest-1', displayName: 'Gita', guest: true, joinedAt: '2026-12-01T10:01:00Z' }
const room = { code: 'ABC234', name: 'Movie night', participants: [asha] }

describe('applyParticipantEvent', () => {
  it('adds someone who joined, at the end', () => {
    const next = applyParticipantEvent(room, { type: 'PARTICIPANT_JOINED', participant: gita })

    expect(next.participants).toEqual([asha, gita])
    expect(room.participants).toEqual([asha]) // the original is untouched
  })

  it('does not list someone twice when the event repeats or the room already had them', () => {
    const withGita = { ...room, participants: [asha, gita] }

    expect(applyParticipantEvent(withGita, { type: 'PARTICIPANT_JOINED', participant: gita })).toBe(
      withGita,
    )
  })

  it('removes someone who left', () => {
    const withGita = { ...room, participants: [asha, gita] }

    const next = applyParticipantEvent(withGita, {
      type: 'PARTICIPANT_LEFT',
      participantId: gita.id,
    })

    expect(next.participants).toEqual([asha])
  })

  it('changes nothing for someone who is not there, for other events, or without a room', () => {
    expect(applyParticipantEvent(room, { type: 'PARTICIPANT_LEFT', participantId: 'nobody' })).toBe(
      room,
    )
    expect(applyParticipantEvent(room, { type: 'HOST_ONLINE' })).toBe(room)
    expect(applyParticipantEvent(room, { type: 'PARTICIPANT_JOINED' })).toBe(room)
    expect(
      applyParticipantEvent(undefined, { type: 'PARTICIPANT_JOINED', participant: gita }),
    ).toBe(undefined)
  })
})

describe('hostGraceMs', () => {
  it('is the time between the event and its deadline, whatever this device thinks the time is', () => {
    expect(
      hostGraceMs({
        timestamp: '2026-12-01T10:00:00.000Z',
        hostGraceDeadline: '2026-12-01T10:00:30.000Z',
      }),
    ).toBe(30_000)
  })

  it('is never negative and survives a malformed event', () => {
    expect(
      hostGraceMs({
        timestamp: '2026-12-01T10:00:30Z',
        hostGraceDeadline: '2026-12-01T10:00:00Z',
      }),
    ).toBe(0)
    expect(hostGraceMs({})).toBe(0)
  })
})

describe('who is connected', () => {
  const online = { ...asha, online: true }
  const away = { ...gita, online: false }
  const both = { ...room, participants: [online, away] }

  it('marks someone as away when their last connection closes', () => {
    const next = applyParticipantEvent(both, {
      type: 'PARTICIPANT_OFFLINE',
      participantId: asha.id,
    })

    expect(next.participants).toEqual([{ ...asha, online: false }, away])
    expect(both.participants[0].online).toBe(true) // the original is untouched
  })

  it('marks someone as back when they connect again', () => {
    const next = applyParticipantEvent(both, { type: 'PARTICIPANT_ONLINE', participantId: gita.id })

    expect(next.participants).toEqual([online, { ...gita, online: true }])
  })

  it('marks someone who has just joined as connected when their connection opens', () => {
    const joined = applyParticipantEvent(room, { type: 'PARTICIPANT_JOINED', participant: gita })

    const next = applyParticipantEvent(joined, {
      type: 'PARTICIPANT_ONLINE',
      participantId: gita.id,
    })

    expect(next.participants[1]).toEqual({ ...gita, online: true })
  })

  it('changes nothing when the room already says so, or the person is not in it', () => {
    expect(
      applyParticipantEvent(both, { type: 'PARTICIPANT_ONLINE', participantId: asha.id }),
    ).toBe(both)
    expect(
      applyParticipantEvent(both, { type: 'PARTICIPANT_OFFLINE', participantId: 'nobody' }),
    ).toBe(both)
  })
})

describe('isParticipantEvent', () => {
  it.each(['PARTICIPANT_JOINED', 'PARTICIPANT_LEFT', 'PARTICIPANT_ONLINE', 'PARTICIPANT_OFFLINE'])(
    'is true for %s',
    (type) => expect(isParticipantEvent({ type })).toBe(true),
  )

  it.each(['HOST_ONLINE', 'HOST_OFFLINE', 'ROOM_CLOSED', undefined])('is false for %s', (type) =>
    expect(isParticipantEvent({ type })).toBe(false),
  )
})

describe('hostAwayFromRoom', () => {
  const SERVER_NOW = Date.UTC(2031, 5, 1, 12, 0, 0) // the server's clock, not this device's
  const NOW = 1_000_000
  const awayFor = (seconds) => ({
    hostOnline: false,
    hostGraceDeadline: new Date(SERVER_NOW + seconds * 1000).toISOString(),
    playback: { serverTime: SERVER_NOW },
  })

  it('is nothing while the host is connected', () => {
    expect(hostAwayFromRoom({ hostOnline: true }, NOW)).toBeNull()
  })

  it("says when the room closes, in this device's time, measured on the server's clock", () => {
    expect(hostAwayFromRoom(awayFor(30), NOW)).toEqual({ closesAt: NOW + 30_000 })
  })

  it('is "any moment now" for a deadline that has passed', () => {
    expect(hostAwayFromRoom(awayFor(-5), NOW)).toEqual({ closesAt: NOW })
  })

  it("falls back to this device's clock when the answer has no server time", () => {
    const room = {
      hostOnline: false,
      hostGraceDeadline: new Date(NOW + 12_000).toISOString(),
    }

    expect(hostAwayFromRoom(room, NOW)).toEqual({ closesAt: NOW + 12_000 })
  })

  it("uses the room's own server time, which music rooms (without playback) also have", () => {
    const room = {
      hostOnline: false,
      hostGraceDeadline: new Date(SERVER_NOW + 20_000).toISOString(),
      serverTime: SERVER_NOW,
    }
    expect(hostAwayFromRoom(room, NOW)).toEqual({ closesAt: NOW + 20_000 })
  })

  it('is nothing when the backend does not say (an older backend), or without a room', () => {
    expect(hostAwayFromRoom({ code: 'ABC234' }, NOW)).toBeNull()
    expect(hostAwayFromRoom({ hostOnline: false }, NOW)).toBeNull()
    expect(hostAwayFromRoom(undefined, NOW)).toBeNull()
  })
})
