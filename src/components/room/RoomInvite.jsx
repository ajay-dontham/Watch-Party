import { Check, Copy, Link2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard'
import { roomPath } from '@/routes/paths'

function CopyButton({ text, label, copiedLabel, Icon, ...buttonProps }) {
  const { copy, status } = useCopyToClipboard()
  const copied = status === 'copied'

  return (
    <Button variant="outline" size="lg" onClick={() => copy(text)} {...buttonProps}>
      {copied ? <Check className="text-success" aria-hidden /> : <Icon aria-hidden />}
      {/* Announced by screen readers when it changes */}
      <span aria-live="polite">
        {copied ? copiedLabel : status === 'failed' ? "Couldn't copy" : label}
      </span>
    </Button>
  )
}

/**
 * The room code, with buttons to copy the code or a link that opens the room directly.
 * `path` is the room's address in the app (its type decides it); a video room's by default.
 */
export function RoomInvite({ code, path = roomPath(code), party = 'watch party' }) {
  const inviteLink = `${window.location.origin}${path}`

  return (
    <div>
      <p className="text-sm text-muted-foreground" id="room-code-label">
        Room code
      </p>
      <p
        aria-labelledby="room-code-label"
        className="mt-1 font-mono text-3xl font-semibold tracking-[0.3em] select-all"
      >
        {code}
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <CopyButton text={code} label="Copy code" copiedLabel="Code copied" Icon={Copy} />
        <CopyButton text={inviteLink} label="Copy link" copiedLabel="Link copied" Icon={Link2} />
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {party === 'watch party'
          ? 'Share either one with the friends you want to watch with.'
          : 'Share either one with the friends you want to listen with.'}
      </p>
    </div>
  )
}
