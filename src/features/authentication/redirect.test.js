import { describe, expect, it } from 'vitest'
import { nextPathFrom, withNext } from './redirect'

const params = (query) => new URLSearchParams(query)

describe('where to go after signing in', () => {
  it('returns to the page that was asked for', () => {
    expect(nextPathFrom(params('next=/rooms/new'))).toBe('/rooms/new')
    expect(nextPathFrom(params('next=%2Fjoin%3Fcode%3DABC234'))).toBe('/join?code=ABC234')
  })

  it('falls back to the home page', () => {
    expect(nextPathFrom(params(''))).toBe('/')
    expect(nextPathFrom(params(''), '/rooms/new')).toBe('/rooms/new')
  })

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
    'rooms/new',
  ])('never leaves the app for %s', (next) => {
    expect(nextPathFrom(params({ next }))).toBe('/')
  })
})

describe('links between sign-in pages', () => {
  it('carry the destination along', () => {
    expect(withNext('/login', '/rooms/new')).toEqual({
      pathname: '/login',
      search: '?next=%2Frooms%2Fnew',
    })
  })

  it('stay clean when there is nowhere special to return to', () => {
    expect(withNext('/login', '/')).toEqual({ pathname: '/login' })
    expect(withNext('/login', undefined)).toEqual({ pathname: '/login' })
  })
})
