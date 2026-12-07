import { describe, expect, it } from 'vitest'
import {
  chatDestination,
  chatReducer,
  chatTopic,
  INITIAL_CHAT,
  NOT_DELIVERED,
  refusalReason,
} from './chatState'

const ME = 'user-me'
const RAVI = 'user-ravi'

let counter = 0
/** A message as the backend sends it. */
function message(text, { by = RAVI, at = 1_796_119_200_000 + counter * 1000, id } = {}) {
  counter += 1
  return {
    id: id ?? `message-${counter}`,
    senderId: by,
    senderName: by === ME ? 'Gita' : 'Ravi',
    text,
    sentAt: at,
  }
}

/** Applies actions in order, starting from an empty chat. */
const after = (...actions) => actions.reduce(chatReducer, INITIAL_CHAT)
const history = (...messages) => ({ type: 'history', messages, userId: ME })
const received = (one) => ({ type: 'received', message: one, userId: ME })
const sent = (key, text, at = 1000) => ({ type: 'sent', key, text, at })
const texts = (state) => state.messages.map(({ text }) => text)

describe('destinations', () => {
  it("are the room's chat topic and the place to send to", () => {
    expect(chatTopic('ABC234')).toBe('/topic/rooms/ABC234/chat')
    expect(chatDestination('ABC234')).toBe('/app/rooms/ABC234/chat')
  })
})

describe('what the room says', () => {
  it('starts empty and not loaded', () => {
    expect(INITIAL_CHAT).toEqual({ messages: [], outgoing: [], loaded: false })
  })

  it('is loaded once the history has arrived, even an empty one', () => {
    expect(after(history()).loaded).toBe(true)
    expect(after(history()).messages).toEqual([])
  })

  it('shows the history, then each new message after it', () => {
    const state = after(history(message('one'), message('two')), received(message('three')))

    expect(texts(state)).toEqual(['one', 'two', 'three'])
  })

  it('shows a message that arrives before the history, and is not loaded yet', () => {
    const early = message('early')

    const state = after(received(early))

    expect(texts(state)).toEqual(['early'])
    expect(state.loaded).toBe(false)
  })

  it('keeps each message once when the history repeats what already arrived live', () => {
    const one = message('one')
    const two = message('two')

    const state = after(history(one), received(two), history(one, two)) // after a reconnection

    expect(texts(state)).toEqual(['one', 'two'])
  })

  it('fills in what was missed while disconnected, in the right place', () => {
    const one = message('one', { at: 1000 })
    const missed = message('missed', { at: 2000 })
    const three = message('three', { at: 3000 })

    const state = after(history(one), received(three), history(one, missed, three))

    expect(texts(state)).toEqual(['one', 'missed', 'three'])
  })

  it('keeps the order of arrival for messages sent in the same millisecond', () => {
    const state = after(
      received(message('first', { at: 5000 })),
      received(message('second', { at: 5000 })),
      received(message('third', { at: 5000 })),
    )

    expect(texts(state)).toEqual(['first', 'second', 'third'])
  })

  it('does not change at all for a message it already has', () => {
    const one = message('one')
    const before = after(history(one))

    expect(chatReducer(before, received(one))).toBe(before)
  })

  it('ignores anything that is not a message', () => {
    const before = after(history(message('one')))

    expect(chatReducer(before, received(null))).toBe(before)
    expect(chatReducer(before, received({ text: 'no id' }))).toBe(before)
    expect(texts(after(history('nonsense', message('real'))))).toEqual(['real'])
  })

  it('keeps the most recent messages when there are very many', () => {
    const many = Array.from({ length: 350 }, (_, index) => message(`#${index}`, { at: index }))

    const state = after(history(...many))

    expect(state.messages).toHaveLength(300)
    expect(state.messages[0].text).toBe('#50')
    expect(state.messages.at(-1).text).toBe('#349')
  })
})

describe("the viewer's own messages", () => {
  it('wait, marked as sending, until the room shows them back', () => {
    const state = after(history(), sent(1, 'hello'))

    expect(state.outgoing).toEqual([{ key: 1, text: 'hello', at: 1000, status: 'sending' }])
    expect(state.messages).toEqual([])
  })

  it('are done when the room shows them back', () => {
    const state = after(history(), sent(1, 'hello'), received(message('hello', { by: ME })))

    expect(state.outgoing).toEqual([])
    expect(texts(state)).toEqual(['hello'])
  })

  it('are done one at a time when the same text was sent twice', () => {
    const twice = after(history(), sent(1, 'ha'), sent(2, 'ha'))

    const once = chatReducer(twice, received(message('ha', { by: ME })))
    expect(once.outgoing.map(({ key }) => key)).toEqual([2])

    const both = chatReducer(once, received(message('ha', { by: ME })))
    expect(both.outgoing).toEqual([])
  })

  it('are not done by someone else saying the same thing', () => {
    const state = after(history(), sent(1, 'hello'), received(message('hello', { by: RAVI })))

    expect(state.outgoing).toHaveLength(1)
  })

  it('are done by the history too, when the connection dropped before they came back', () => {
    const old = message('hello', { by: ME, at: 1000 })
    const before = after(history(old), sent(1, 'hello'))

    // Reconnected: the history has the earlier "hello" and the one just sent
    const state = chatReducer(before, history(old, message('hello', { by: ME, at: 9000 })))

    expect(state.outgoing).toEqual([])
    expect(texts(state)).toEqual(['hello', 'hello'])
  })

  it('are not done by an old message of theirs with the same text', () => {
    const old = message('hello', { by: ME })

    const state = after(history(old), sent(1, 'hello'), history(old))

    expect(state.outgoing).toHaveLength(1)
  })
})

describe('messages that do not get through', () => {
  it('a refusal marks the oldest waiting message as failed, with the reason', () => {
    const state = after(sent(1, 'first'), sent(2, 'second'), {
      type: 'refused',
      reason: 'Message cannot exceed 500 characters',
    })

    expect(state.outgoing).toEqual([
      expect.objectContaining({
        key: 1,
        status: 'failed',
        reason: 'Message cannot exceed 500 characters',
      }),
      expect.objectContaining({ key: 2, status: 'sending' }),
    ])
  })

  it('a refusal with nothing waiting changes nothing', () => {
    const before = after(history(message('one')))

    expect(chatReducer(before, { type: 'refused', reason: 'No' })).toBe(before)
  })

  it('a message nothing came back for is marked as not delivered', () => {
    const state = after(sent(1, 'hello'), { type: 'timed-out', key: 1 })

    expect(state.outgoing[0]).toMatchObject({ status: 'failed', reason: NOT_DELIVERED })
  })

  it('a failed message can be sent again, and is then waiting again', () => {
    const state = after(
      sent(1, 'hello', 1000),
      { type: 'timed-out', key: 1 },
      { type: 'retried', key: 1, at: 9000 },
    )

    expect(state.outgoing).toEqual([
      { key: 1, text: 'hello', at: 9000, status: 'sending', reason: undefined },
    ])
  })

  it('a failed message can be removed', () => {
    const state = after(sent(1, 'hello'), sent(2, 'world'), { type: 'discarded', key: 1 })

    expect(state.outgoing.map(({ key }) => key)).toEqual([2])
  })

  it('a message that timed out here is taken for delivered when the room shows it after all', () => {
    const failed = after(history(), sent(1, 'hello'), { type: 'timed-out', key: 1 })

    // The history after a slow reconnection shows it arrived: keeping "Not delivered" next to it
    // would be wrong, and "Try again" would send it twice
    const state = chatReducer(failed, received(message('hello', { by: ME })))

    expect(state.outgoing).toEqual([])
  })

  it('a message the room refused is not taken for delivered when the same text arrives later', () => {
    const refused = after(history(), sent(1, 'hello'), {
      type: 'refused',
      reason: 'You are sending messages too quickly.',
    })

    // It was not delivered: a message with the same text is another one
    const state = chatReducer(refused, received(message('hello', { by: ME })))

    expect(state.outgoing).toHaveLength(1)
  })
})

describe('refusalReason', () => {
  it('drops the field name the backend puts in front of a validation message', () => {
    expect(refusalReason('text: Message cannot be empty')).toBe('Message cannot be empty')
  })

  it('keeps any other reason as it is', () => {
    expect(refusalReason('The message could not be processed')).toBe(
      'The message could not be processed',
    )
  })

  it('has something to say when the backend gave no reason', () => {
    expect(refusalReason('')).toBe('The message could not be sent.')
    expect(refusalReason(undefined)).toBe('The message could not be sent.')
  })
})
