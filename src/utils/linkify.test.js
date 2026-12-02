import { describe, expect, it } from 'vitest'
import { splitLinks } from './linkify'

const link = (href) => ({ text: href, href })

describe('splitLinks', () => {
  it('leaves text without links as one part', () => {
    expect(splitLinks('see you at eight')).toEqual([{ text: 'see you at eight' }])
  })

  it('has no parts for no text', () => {
    expect(splitLinks('')).toEqual([])
  })

  it('finds a link in the middle of a sentence', () => {
    expect(splitLinks('watch https://example.com/video tonight')).toEqual([
      { text: 'watch ' },
      link('https://example.com/video'),
      { text: ' tonight' },
    ])
  })

  it('finds a message that is only a link, and several links', () => {
    expect(splitLinks('http://a.example/1')).toEqual([link('http://a.example/1')])
    expect(splitLinks('https://a.example and https://b.example')).toEqual([
      link('https://a.example'),
      { text: ' and ' },
      link('https://b.example'),
    ])
  })

  it('keeps the query string and fragment in the link', () => {
    const address = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=42s#comments'

    expect(splitLinks(address)).toEqual([link(address)])
  })

  it.each([
    ['is it https://example.com/page?', 'https://example.com/page', '?'],
    ['look: https://example.com.', 'https://example.com', '.'],
    ['two, https://example.com/a, and more', 'https://example.com/a', ', and more'],
    ['(see https://example.com/a)', 'https://example.com/a', ')'],
    ['wow https://example.com/a!!!', 'https://example.com/a', '!!!'],
  ])('leaves the punctuation of the sentence out of the link in "%s"', (text, href, rest) => {
    const parts = splitLinks(text)

    expect(parts.find((part) => part.href)).toEqual(link(href))
    expect(parts.at(-1)).toEqual({ text: rest })
  })

  it('keeps a closing bracket that belongs to the link', () => {
    const address = 'https://en.wikipedia.org/wiki/Big_Buck_Bunny_(film)'

    expect(splitLinks(`read ${address}`)).toEqual([{ text: 'read ' }, link(address)])
  })

  it('preserves every character of the original text', () => {
    const text = 'a  https://example.com/x,\n\nb (https://example.org). c'

    expect(
      splitLinks(text)
        .map((part) => part.text)
        .join(''),
    ).toBe(text)
  })

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://example.com/file',
    'file:///etc/passwd',
    'www.example.com',
    'example.com/page',
    'mailto:someone@example.com',
    'https://',
  ])('never makes a link of "%s"', (text) => {
    expect(splitLinks(text).some((part) => part.href)).toBe(false)
  })

  it('does not let markup into the link', () => {
    const parts = splitLinks('https://example.com/"onmouseover="alert(1)')

    expect(parts[0]).toEqual(link('https://example.com/'))
  })
})
