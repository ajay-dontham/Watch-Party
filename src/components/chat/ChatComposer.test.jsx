import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ChatComposer } from './ChatComposer'

function renderComposer({ connected = true, onSend = vi.fn(() => true) } = {}) {
  render(<ChatComposer connected={connected} onSend={onSend} />)
  return { onSend, user: userEvent.setup() }
}

const box = () => screen.getByRole('textbox', { name: 'Message' })
const sendButton = () => screen.getByRole('button', { name: 'Send message' })
/** Sets the box's text in one go (typing 500 characters one by one is slow). */
const write = (text) => fireEvent.change(box(), { target: { value: text } })

describe('sending', () => {
  it('sends with Enter and empties the box', async () => {
    const { user, onSend } = renderComposer()

    await user.type(box(), 'hello there{Enter}')

    expect(onSend).toHaveBeenCalledWith('hello there')
    expect(box()).toHaveValue('')
    expect(box()).toHaveFocus() // ready for the next message
  })

  it('sends with the button', async () => {
    const { user, onSend } = renderComposer()

    await user.type(box(), 'hello')
    await user.click(sendButton())

    expect(onSend).toHaveBeenCalledWith('hello')
    expect(box()).toHaveValue('')
  })

  it('starts a new line with Shift+Enter', async () => {
    const { user, onSend } = renderComposer()

    await user.type(box(), 'one{Shift>}{Enter}{/Shift}two')

    expect(onSend).not.toHaveBeenCalled()
    expect(box()).toHaveValue('one\ntwo')
  })

  it('leaves Enter to an input method that is composing a character', () => {
    const { onSend } = renderComposer()
    write('こんにち')

    fireEvent.keyDown(box(), { key: 'Enter', isComposing: true })

    expect(onSend).not.toHaveBeenCalled()
    expect(box()).toHaveValue('こんにち')
  })

  it('keeps what was written when it could not be sent', async () => {
    const { user } = renderComposer({ onSend: vi.fn(() => false) })

    await user.type(box(), 'hello{Enter}')

    expect(box()).toHaveValue('hello')
  })
})

describe('what cannot be sent', () => {
  it('nothing, or only spaces', async () => {
    const { user, onSend } = renderComposer()
    expect(sendButton()).toBeDisabled()

    await user.type(box(), '   {Enter}')

    expect(sendButton()).toBeDisabled()
    expect(onSend).not.toHaveBeenCalled()
  })

  it('more than 500 characters: it says so and counts', () => {
    const { onSend } = renderComposer()

    write('a'.repeat(501))
    fireEvent.keyDown(box(), { key: 'Enter' })

    expect(screen.getByRole('alert')).toHaveTextContent('Messages can be up to 500 characters.')
    expect(screen.getByText('501/500')).toBeVisible()
    expect(box()).toBeInvalid()
    expect(sendButton()).toBeDisabled()
    expect(onSend).not.toHaveBeenCalled()
  })

  it('exactly 500 characters can be sent', () => {
    const { onSend } = renderComposer()

    write('a'.repeat(500))
    fireEvent.keyDown(box(), { key: 'Enter' })

    expect(onSend).toHaveBeenCalledTimes(1)
  })

  it('shows the count only when getting close to the limit', () => {
    renderComposer()

    write('a'.repeat(399))
    expect(screen.queryByText('399/500')).not.toBeInTheDocument()

    write('a'.repeat(400))
    expect(screen.getByText('400/500')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not count the spaces around the message, which are not sent', () => {
    renderComposer()

    write(`   ${'a'.repeat(500)}   `)

    expect(screen.getByText('500/500')).toBeVisible()
    expect(sendButton()).toBeEnabled()
  })
})

describe('without a connection', () => {
  it('writing stays possible, sending does not, and it says why', async () => {
    const { user, onSend } = renderComposer({ connected: false })

    await user.type(box(), 'hello{Enter}')

    expect(box()).toHaveValue('hello')
    expect(sendButton()).toBeDisabled()
    expect(onSend).not.toHaveBeenCalled()
    expect(
      screen.getByText('Not connected: you can send again once the connection is back.'),
    ).toBeVisible()
  })
})
