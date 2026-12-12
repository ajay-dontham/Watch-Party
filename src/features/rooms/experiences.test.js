import { describe, expect, it } from 'vitest'
import {
  createRoomPath,
  joinRoomPath,
  musicRoomPath,
  roomPath,
  roomPathFor,
  roomTypeFromParam,
} from '@/routes/paths'
import { experienceOf, mismatchedRoomType, roomTypeOf } from './experiences'

describe('room types', () => {
  it('treats a room without a type, from an older backend, as a video room', () => {
    expect(roomTypeOf({ code: 'ABC234' })).toBe('VIDEO')
    expect(roomTypeOf({ type: 'VIDEO' })).toBe('VIDEO')
    expect(roomTypeOf({ type: 'MUSIC' })).toBe('MUSIC')
    expect(experienceOf(undefined).party).toBe('watch party')
    expect(experienceOf('MUSIC').party).toBe('music party')
  })

  it('recognises only the backend telling that a room is of the other type', () => {
    const mismatch = (data) => Object.assign(new Error('x'), { status: 409, data })

    expect(mismatchedRoomType(mismatch({ code: 'ROOM_TYPE_MISMATCH', roomType: 'MUSIC' }))).toBe(
      'MUSIC',
    )
    // A full room is a 409 too
    expect(mismatchedRoomType(mismatch({ detail: 'Room is full' }))).toBeNull()
    expect(mismatchedRoomType(Object.assign(new Error('x'), { status: 409 }))).toBeNull()
    // A type this app does not know is not something to navigate to
    expect(mismatchedRoomType(mismatch({ code: 'ROOM_TYPE_MISMATCH', roomType: 'X' }))).toBeNull()
    expect(mismatchedRoomType(null)).toBeNull()
  })
})

describe('room addresses', () => {
  it('puts video rooms where they always were and music rooms under /music', () => {
    expect(roomPath('ABC234')).toBe('/rooms/ABC234')
    expect(musicRoomPath('ABC234')).toBe('/music/ABC234')
    expect(roomPathFor('MUSIC', 'ABC234')).toBe('/music/ABC234')
    expect(roomPathFor('VIDEO', 'ABC234')).toBe('/rooms/ABC234')
    expect(roomPathFor(undefined, 'ABC234')).toBe('/rooms/ABC234')
  })

  it('names the type in the create and join addresses, except where it is the default', () => {
    expect(createRoomPath('VIDEO')).toBe('/rooms/new')
    expect(createRoomPath('MUSIC')).toBe('/rooms/new?type=music')
    expect(joinRoomPath('VIDEO')).toBe('/join?type=video')
    expect(joinRoomPath('MUSIC')).toBe('/join?type=music')
    expect(joinRoomPath(null)).toBe('/join')
  })

  it('reads the type back from an address, ignoring anything else', () => {
    expect(roomTypeFromParam('music')).toBe('MUSIC')
    expect(roomTypeFromParam('Music')).toBe('MUSIC')
    expect(roomTypeFromParam('video')).toBe('VIDEO')
    expect(roomTypeFromParam('podcast')).toBeNull()
    expect(roomTypeFromParam(null)).toBeNull()
  })
})
