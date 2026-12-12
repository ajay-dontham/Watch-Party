import { Crown } from 'lucide-react'

function Badge({ children, tone = 'muted' }) {
  const tones = {
    muted: 'bg-muted text-muted-foreground',
    brand: 'bg-primary/20 text-brand',
    warning: 'bg-warning/15 text-warning',
  }
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>
      {children}
    </span>
  )
}

/**
 * Everyone in the room, in the order they joined, marking the host, guests, the viewer, and
 * anyone who is not connected at the moment.
 *
 * @param participants [{ id, displayName, guest, joinedAt, online? }]. `online: false` means the
 *                     person has no connection to the room right now (a closed tab, a lost
 *                     network). The backend removes them if they stay away for long.
 * @param framed       in a card of its own (default), or bare, inside something that already is one
 * @param buffering    { [id]: true } for people whose player is waiting for data (music rooms)
 */
export function ParticipantList({
  participants,
  hostId,
  currentUserId,
  maxParticipants,
  framed = true,
  buffering = {},
}) {
  return (
    <section
      aria-labelledby="participants-heading"
      className={framed ? 'rounded-2xl border bg-card p-5' : ''}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="participants-heading" className="font-medium">
          In the room
        </h2>
        <p className="text-sm text-muted-foreground">
          {participants.length} of {maxParticipants}
        </p>
      </div>

      <ul className="mt-4 space-y-3">
        {participants.map(({ id, displayName, guest, online }) => {
          // The viewer is looking at this page: whatever a moment-old answer says, they are here
          const away = online === false && id !== currentUserId
          return (
            <li key={id} className="flex items-center gap-3">
              <span
                aria-hidden
                className={`flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/20 text-sm font-semibold text-brand uppercase ${away ? 'opacity-40' : ''}`}
              >
                {displayName.charAt(0)}
              </span>
              <span
                className={`min-w-0 flex-1 truncate text-sm font-medium ${away ? 'text-muted-foreground' : ''}`}
              >
                {displayName}
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                {away && <Badge tone="warning">Away</Badge>}
                {!away && buffering[id] && <Badge tone="warning">Buffering</Badge>}
                {id === hostId && (
                  <Badge tone="brand">
                    <Crown className="mr-1 inline size-3 -translate-y-px" aria-hidden />
                    Host
                  </Badge>
                )}
                {id === currentUserId && <Badge>You</Badge>}
                {guest && <Badge>Guest</Badge>}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
