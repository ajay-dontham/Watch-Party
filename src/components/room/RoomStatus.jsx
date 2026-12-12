import { LoaderCircle, UserX } from 'lucide-react'
import { useCountdown } from '@/hooks/useCountdown'
import { SOCKET_STATUS } from '@/services/websocket/roomSocket'

const INDICATORS = {
  [SOCKET_STATUS.connected]: { label: 'Live', dot: 'bg-success' },
  [SOCKET_STATUS.connecting]: { label: 'Connecting…', dot: 'bg-muted-foreground animate-pulse' },
  [SOCKET_STATUS.reconnecting]: { label: 'Reconnecting…', dot: 'bg-warning animate-pulse' },
}

/** A small pill that says whether this page is receiving live updates. */
export function ConnectionIndicator({ connection }) {
  const indicator = INDICATORS[connection]
  if (!indicator) {
    return null
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
      <span className={`size-2 rounded-full ${indicator.dot}`} aria-hidden />
      {indicator.label}
    </span>
  )
}

function Notice({ Icon, children, spin = false }) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning"
    >
      <Icon className={`mt-0.5 size-4 shrink-0 ${spin ? 'animate-spin' : ''}`} aria-hidden />
      <p className="text-foreground">{children}</p>
    </div>
  )
}

function formatSeconds(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function HostAwayNotice({ closesAt, party }) {
  const seconds = useCountdown(closesAt)
  return (
    <Notice Icon={UserX}>
      <span className="font-medium">The host has disconnected.</span>{' '}
      {seconds > 0 ? (
        <>
          The {party} ends in{' '}
          <span className="font-medium tabular-nums">{formatSeconds(seconds)}</span> unless they
          come back.
        </>
      ) : (
        `The ${party} is about to end.`
      )}
    </Notice>
  )
}

/**
 * What is going on with the live connection, when it needs saying:
 * this page lost its connection, or the host lost theirs. `party` names the room ("watch party").
 */
export function RoomNotices({ connection, hostAway, isHost, party = 'watch party' }) {
  if (connection === SOCKET_STATUS.reconnecting) {
    return (
      <Notice Icon={LoaderCircle} spin>
        <span className="font-medium">Connection lost. Reconnecting…</span>{' '}
        {isHost
          ? `You are the host: if you stay disconnected, the ${party} ends for everyone.`
          : 'You will see the latest again as soon as the connection is back.'}
      </Notice>
    )
  }
  // (The host knows: they are told about their own connection, above)
  if (hostAway && !isHost) {
    return <HostAwayNotice closesAt={hostAway.closesAt} party={party} />
  }
  return null
}
