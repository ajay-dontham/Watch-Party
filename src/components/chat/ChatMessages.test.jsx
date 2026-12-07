import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ChatMessages } from './ChatMessages'

const ME = 'user-me'
const RAVI = 'user-ravi'
const MEERA = 'user-meera'
const NAMES = { [ME]: 'Gita', [RAVI]: 'Ravi', [MEERA]: 'Meera' }
const TEN_O_CLOCK = Date.UTC(2026, 11, 1, 10, 0, 0)
const MINUTE = 60_000

let counter = 0
function message(text, by = RAVI, minutesIn = 0) {
  counter += 1
  return {
    id: `message-${counter}`,
    senderId: by,
    senderName: NAMES[by],
    text,
    sentAt: TEN_O_CLOCK + minutesIn * MINUTE,
  }
}

function renderMessages(props = {}) {
  const handlers = { onRetry: vi.fn(), onDiscard: vi.fn() }
  const all = {
    messages: [],
    outgoing: [],
    loaded: true,
    currentUserId: ME,
    hostId: RAVI,
    ...handlers,
    ...props,
  }
  const view = render(<ChatMessages {...all} />)
  return {
    ...handlers,
    user: userEvent.setup(),
    update: (changed) => view.rerender(<ChatMessages {...all} {...changed} />),
  }
}

const log = () => screen.getByRole('log', { name: 'Messages' })
const items = () => within(log()).getAllByRole('listitem')

describe('before there is anything to show', () => {
  it('says it is loading until the history has arrived', () => {
    renderMessages({ loaded: false })

    expect(within(log()).getByText('Loading messages…')).toBeVisible()
  })

  it('invites the first message in an empty room', () => {
    renderMessages()

    expect(within(log()).getByText('No messages yet. Say hello to the room.')).toBeVisible()
  })
})

describe('messages', () => {
  it('show who said what, and when', () => {
    renderMessages({ messages: [message('shall we start?', MEERA)] })

    const [item] = items()
    expect(within(item).getByText('Meera')).toBeVisible()
    expect(within(item).getByText('shall we start?')).toBeVisible()
    expect(within(item).getByText(/\d{1,2}[:.]\d{2}/)).toHaveAttribute(
      'datetime',
      '2026-12-01T10:00:00.000Z',
    )
  })

  it("mark the viewer's own messages as theirs, and the host's as the host's", () => {
    renderMessages({ messages: [message('hi all', RAVI), message('hello!', ME)] })

    const [fromHost, own] = items()
    expect(within(fromHost).getByText('Ravi')).toBeVisible()
    expect(within(fromHost).getByText('Host')).toBeVisible()
    expect(within(own).getByText('You')).toBeVisible()
    expect(within(own).queryByText('Host')).not.toBeInTheDocument()
  })

  it('show the name once for messages one person sends in a row', () => {
    renderMessages({
      messages: [message('one', MEERA, 0), message('two', MEERA, 1), message('three', RAVI, 1)],
    })

    expect(screen.getAllByText('Meera')).toHaveLength(1)
    expect(screen.getAllByText('Ravi')).toHaveLength(1)
    expect(items()).toHaveLength(3)
  })

  it('show the name again after a pause of more than five minutes', () => {
    renderMessages({ messages: [message('before', MEERA, 0), message('after', MEERA, 6)] })

    expect(screen.getAllByText('Meera')).toHaveLength(2)
  })

  it('keep line breaks and are never treated as markup', () => {
    renderMessages({
      messages: [message('line one\nline two <b>bold</b> <img src=x onerror=alert(1)>')],
    })

    const text = screen.getByText(/line one/)
    expect(text).toHaveTextContent('line one line two <b>bold</b> <img src=x onerror=alert(1)>')
    expect(text.querySelector('b, img')).toBeNull()
    expect(text.className).toContain('whitespace-pre-wrap')
  })

  it('turn web addresses into links that open elsewhere and tell the site nothing', () => {
    renderMessages({ messages: [message('watch https://example.com/video, it is good')] })

    const link = screen.getByRole('link', { name: 'https://example.com/video' })
    expect(link).toHaveAttribute('href', 'https://example.com/video')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow')
    expect(screen.getByText(/it is good/)).toHaveTextContent(
      'watch https://example.com/video, it is good',
    )
  })

  it('never link anything but web addresses', () => {
    renderMessages({ messages: [message('click javascript:alert(1) or data:text/html,x')] })

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})

describe("the viewer's messages on their way", () => {
  it('are shown after the conversation, as sending', () => {
    renderMessages({
      messages: [message('hi', RAVI)],
      outgoing: [{ key: 1, text: 'hello!', at: 0, status: 'sending' }],
    })

    const last = items().at(-1)
    expect(within(last).getByText('hello!')).toBeVisible()
    expect(within(last).getByText('Sending…')).toBeVisible()
    expect(screen.queryByText('No messages yet. Say hello to the room.')).toBeNull()
  })

  it('say why when they failed, and can be sent again or removed', async () => {
    const { user, onRetry, onDiscard } = renderMessages({
      outgoing: [
        {
          key: 7,
          text: 'hello!',
          at: 0,
          status: 'failed',
          reason: 'Not delivered. Check your connection and try again.',
        },
      ],
    })

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Not delivered. Check your connection and try again.',
    )
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledWith(7)
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(onDiscard).toHaveBeenCalledWith(7)
  })
})

describe('scrolling', () => {
  /** jsdom has no layout: give the list a size, and a position as if the viewer scrolled there. */
  function scrollTo(scrollTop, { scrollHeight = 1000, clientHeight = 300 } = {}) {
    Object.defineProperties(log(), {
      scrollHeight: { configurable: true, value: scrollHeight },
      clientHeight: { configurable: true, value: clientHeight },
    })
    log().scrollTop = scrollTop
    fireEvent.scroll(log())
  }

  it('stays at the newest message while the viewer is reading there', () => {
    const first = [message('one'), message('two')]
    const { update } = renderMessages({ messages: first })
    scrollTo(700) // at the bottom

    Object.defineProperty(log(), 'scrollHeight', { configurable: true, value: 1100 })
    update({ messages: [...first, message('three')] })

    expect(log().scrollTop).toBe(1100)
    expect(screen.queryByRole('button', { name: /new message/ })).not.toBeInTheDocument()
  })

  it('leaves a viewer who is reading older messages where they are, and says what is new', async () => {
    const first = [message('one'), message('two')]
    const { update, user } = renderMessages({ messages: first })
    scrollTo(200) // scrolled up

    update({ messages: [...first, message('three')] })
    expect(log().scrollTop).toBe(200)
    expect(screen.getByRole('button', { name: '1 new message' })).toBeVisible()

    update({ messages: [...first, message('three'), message('four')] })
    await user.click(screen.getByRole('button', { name: '2 new messages' }))

    expect(log().scrollTop).toBe(1000)
  })

  it('stops saying so once the viewer is back at the bottom', () => {
    const first = [message('one')]
    const { update } = renderMessages({ messages: first })
    scrollTo(200)
    update({ messages: [...first, message('two')] })
    expect(screen.getByRole('button', { name: '1 new message' })).toBeVisible()

    scrollTo(700)

    expect(screen.queryByRole('button', { name: /new message/ })).not.toBeInTheDocument()
  })

  it('keeps following, and counting, once the oldest messages are being dropped', () => {
    // A full chat: every new message pushes the oldest one out, so the count stays the same
    const full = Array.from({ length: 300 }, (_, index) => message(`old ${index}`))
    const { update } = renderMessages({ messages: full })
    scrollTo(700) // at the bottom

    Object.defineProperty(log(), 'scrollHeight', { configurable: true, value: 1100 })
    const one = [...full.slice(1), message('new one')]
    update({ messages: one })
    expect(log().scrollTop).toBe(1100) // followed the newest

    scrollTo(200) // now reading older ones
    const two = [...one.slice(2), message('new two'), message('new three')]
    update({ messages: two })
    expect(log().scrollTop).toBe(200)
    expect(screen.getByRole('button', { name: '2 new messages' })).toBeVisible()
  })

  it('goes to the bottom when the viewer sends something, wherever they were', () => {
    const { update } = renderMessages({ messages: [message('one'), message('two')] })
    scrollTo(200)

    update({ outgoing: [{ key: 1, text: 'mine', at: 0, status: 'sending' }] })

    expect(log().scrollTop).toBe(1000)
  })

  it('can be scrolled with the keyboard', () => {
    renderMessages({ messages: [message('one')] })

    expect(log()).toHaveAttribute('tabindex', '0')
  })
})
