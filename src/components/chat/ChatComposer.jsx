import { SendHorizontal } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { CHAT_MAX_LENGTH } from '@/constants/chat'

const COUNTER_FROM = CHAT_MAX_LENGTH - 100
const MAX_HEIGHT_PX = 128

/**
 * Where a message is written. Enter sends; Shift+Enter starts a new line.
 *
 * @param connected whether a message can be sent right now. Writing stays possible either way.
 * @param onSend    (text) => boolean: true when the message was sent, which empties the box
 */
export function ChatComposer({ connected, onSend }) {
  const [text, setText] = useState('')
  const box = useRef(null)
  const id = useId()
  const length = text.trim().length
  const tooLong = length > CHAT_MAX_LENGTH
  const canSend = connected && length > 0 && !tooLong

  // The box grows with what is written in it, up to a few lines
  const fitHeight = () => {
    box.current.style.height = 'auto'
    box.current.style.height = `${Math.min(box.current.scrollHeight, MAX_HEIGHT_PX)}px`
  }

  const submit = (event) => {
    event?.preventDefault()
    if (canSend && onSend(text)) {
      setText('')
      box.current.style.height = 'auto'
      box.current.focus()
    }
  }

  const onKeyDown = (event) => {
    // While an input method is composing a character, Enter belongs to it
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      submit()
    }
  }

  const help = tooLong
    ? `Messages can be up to ${CHAT_MAX_LENGTH} characters.`
    : !connected
      ? 'Not connected: you can send again once the connection is back.'
      : null

  return (
    <form onSubmit={submit} className="border-t p-3">
      <div className="flex items-end gap-2">
        <label htmlFor={id} className="sr-only">
          Message
        </label>
        <textarea
          ref={box}
          id={id}
          rows={1}
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            fitHeight()
          }}
          onKeyDown={onKeyDown}
          placeholder="Write a message"
          autoComplete="off"
          enterKeyHint="send"
          aria-invalid={tooLong ? true : undefined}
          aria-describedby={help ? `${id}-help` : undefined}
          className="min-h-10 flex-1 resize-none rounded-xl border border-input bg-input/30 px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
        />
        <Button
          type="submit"
          size="icon-lg"
          className="size-10"
          disabled={!canSend}
          aria-label="Send message"
        >
          <SendHorizontal aria-hidden />
        </Button>
      </div>

      {(help || length >= COUNTER_FROM) && (
        <div className="mt-2 flex items-start justify-between gap-3 text-xs">
          <p
            id={`${id}-help`}
            // "Not connected" is already announced by the room's own notice
            role={tooLong ? 'alert' : undefined}
            className={tooLong ? 'text-destructive' : 'text-muted-foreground'}
          >
            {help}
          </p>
          {length >= COUNTER_FROM && (
            <p
              className={`shrink-0 tabular-nums ${tooLong ? 'text-destructive' : 'text-muted-foreground'}`}
            >
              <span className="sr-only">Characters: </span>
              {length}/{CHAT_MAX_LENGTH}
            </p>
          )}
        </div>
      )}
    </form>
  )
}
