import { ChevronDown, ChevronUp, ListMusic, Trash2, X } from 'lucide-react'
import { useId } from 'react'
import { Equalizer } from '@/components/common/Equalizer'
import { AddSongDialog } from '@/components/music/AddSongDialog'
import { TrackCover } from '@/components/music/TrackArtwork'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { creditsOf } from '@/features/music/musicState'
import { useQueueEditing } from '@/features/music/useQueueEditing'
import { PLAYER_STATUS } from '@/services/video/playerState'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'
import { formatTime } from '@/utils/formatTime'

const iconButton =
  'flex size-8 shrink-0 items-center justify-center rounded-full sm:size-9 text-muted-foreground outline-none transition-colors hover:bg-white/10 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-30'

function NowPlayingMark() {
  const playing = useMusicPlayerStore((state) => state.player.status === PLAYER_STATUS.playing)
  return <Equalizer bars={3} active={playing} className="h-4" barClassName="w-1" />
}

/**
 * Removes a song. An uploaded song asks first: its file is deleted with it, and it would have to
 * be uploaded again. A song from a link can simply be added again.
 */
function RemoveButton({ track, onRemove, disabled }) {
  const label = `Remove ${track.title}`
  const button = (
    <button
      type="button"
      className={`${iconButton} hover:text-destructive`}
      aria-label={label}
      title="Remove from the queue"
      disabled={disabled}
      onClick={track.source?.provider === 'UPLOAD' ? undefined : () => onRemove(track.id)}
    >
      <Trash2 className="size-4" aria-hidden />
    </button>
  )
  if (track.source?.provider !== 'UPLOAD') {
    return button
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{button}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove “{track.title}”?</AlertDialogTitle>
          <AlertDialogDescription>
            It was uploaded to this room, and its file is deleted with it. To hear it again, it
            would have to be uploaded again.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => onRemove(track.id)}>
            Remove
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/**
 * A song of the queue: its place (or the equalizer, for the song playing), cover, title and who
 * added it; picking it plays it (for those who may control the music); and the buttons to move
 * it (the host) and to remove it (the host, or whoever added it).
 */
function QueueItem({
  track,
  position,
  current,
  canSelect,
  canRemove,
  canReorder,
  onSelect,
  onMoveUp,
  onMoveDown,
  onRemove,
  pending,
}) {
  const detailsId = useId()
  const lengthId = useId()
  const selectable = canSelect && !current
  const details = [creditsOf(track), track.addedByName && `added by ${track.addedByName}`]
    .filter(Boolean)
    .join(' · ')
  const length = track.durationMs > 0 ? formatTime(track.durationMs / 1000) : null
  // As a button, the row is named by what it does and the song ("Play Midnight City"), the words
  // shown in it; the rest is read as its description. (Named otherwise than by what it shows, a
  // voice control user saying what they see would miss it.)
  const content = (
    <>
      <span
        aria-hidden={selectable || undefined}
        className="flex w-5 shrink-0 justify-center text-sm text-muted-foreground tabular-nums"
      >
        {current ? <NowPlayingMark /> : position}
      </span>
      <TrackCover
        track={track}
        className="size-11 shrink-0 rounded-sm shadow-lg sm:size-14 shadow-black/40 ring-1 ring-white/10"
      />
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-medium ${current ? 'text-room-accent' : ''}`}>
          {/* (The space outside the hidden word: inside it, some name calculations drop it) */}
          {selectable && <span className="sr-only">Play</span>} {track.title}
        </span>
        <span
          id={detailsId}
          aria-hidden={selectable || undefined}
          className="block truncate text-sm text-muted-foreground"
        >
          {details}
        </span>
      </span>
      {/* On a phone the title needs the room: the length is still read out, not shown */}
      {length && (
        <span
          id={lengthId}
          aria-hidden={selectable || undefined}
          className="sr-only shrink-0 text-sm text-muted-foreground tabular-nums sm:not-sr-only"
        >
          {length}
        </span>
      )}
    </>
  )
  const rowClass = 'flex min-w-0 flex-1 items-center gap-3 sm:gap-4 rounded-2xl px-2 py-2 text-left'

  return (
    <li
      aria-current={current || undefined}
      className={`group flex min-w-0 items-center gap-1 rounded-2xl motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-500 ${
        current ? 'bg-white/[0.07] ring-1 ring-white/10' : ''
      }`}
    >
      {selectable ? (
        <button
          type="button"
          className={`${rowClass} outline-none transition-colors hover:bg-white/[0.06] focus-visible:ring-3 focus-visible:ring-ring/50`}
          onClick={() => onSelect(track.id)}
          aria-describedby={length ? `${detailsId} ${lengthId}` : detailsId}
        >
          {content}
        </button>
      ) : (
        <div className={rowClass}>{content}</div>
      )}
      {(canReorder || canRemove) && (
        <span className="flex shrink-0 items-center pr-1">
          {canReorder && (
            <>
              <button
                type="button"
                className={iconButton}
                aria-label={`Move ${track.title} up`}
                title="Move up"
                disabled={pending || !onMoveUp}
                onClick={onMoveUp}
              >
                <ChevronUp className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                className={iconButton}
                aria-label={`Move ${track.title} down`}
                title="Move down"
                disabled={pending || !onMoveDown}
                onClick={onMoveDown}
              >
                <ChevronDown className="size-4" aria-hidden />
              </button>
            </>
          )}
          {canRemove && <RemoveButton track={track} onRemove={onRemove} disabled={pending} />}
        </span>
      )}
    </li>
  )
}

/**
 * The room's queue: what is playing and what comes next, and who added each song. For those who
 * may: adding songs, playing one picked here, moving songs up and down, removing them (see
 * features/music/permissions.js). Every change goes to the room and comes back to everyone.
 *
 * @param permissions from musicPermissions(room, userId)
 */
export function QueuePanel({ code, queue, currentTrackId, permissions, onSelect }) {
  const { canAdd, canControl, canReorder, canRemove } = permissions
  const editing = useQueueEditing(code)

  return (
    <section aria-labelledby="up-next-title">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="up-next-title" className="font-display text-2xl font-extrabold tracking-tight">
          Up next{' '}
          <span className="font-sans text-sm font-normal tracking-normal text-muted-foreground">
            {queue.length === 1 ? '1 song' : `${queue.length} songs`}
          </span>
        </h2>
        {canAdd && <AddSongDialog code={code} />}
      </div>

      {editing.error && (
        <p
          role="alert"
          className="mt-3 flex items-start justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {editing.error}
          <button
            type="button"
            className="rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            aria-label="Dismiss"
            onClick={editing.dismiss}
          >
            <X className="size-4" aria-hidden />
          </button>
        </p>
      )}

      {queue.length === 0 ? (
        <div className="mt-6 flex flex-col items-center px-4 pb-4 text-center">
          <span className="flex size-14 items-center justify-center rounded-sm border border-dashed border-white/25">
            <ListMusic className="size-6 text-muted-foreground" aria-hidden />
          </span>
          <p className="mt-3 font-medium">The queue is empty</p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {canAdd
              ? 'Add the first song: paste a link from YouTube, YouTube Music or Spotify, or a link to an audio file.'
              : 'The host adds the songs in this room. They show here.'}
          </p>
        </div>
      ) : (
        // Side by side only where each column is wide enough for a song's title beside its
        // buttons (26rem); otherwise one song per line
        <ol
          aria-label="Songs in the queue"
          className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,26rem),1fr))] gap-x-6 gap-y-1"
        >
          {queue.map((track, index) => (
            <QueueItem
              key={track.id}
              track={track}
              position={index + 1}
              current={track.id === currentTrackId}
              canSelect={canControl}
              canReorder={canReorder}
              canRemove={canRemove(track, currentTrackId)}
              pending={editing.pending}
              onSelect={onSelect}
              // Up: after the song two above (or to the top); down: after the song below
              onMoveUp={
                index > 0 ? () => editing.move(track.id, queue[index - 2]?.id ?? null) : null
              }
              onMoveDown={
                index < queue.length - 1 ? () => editing.move(track.id, queue[index + 1].id) : null
              }
              onRemove={editing.remove}
            />
          ))}
        </ol>
      )}
    </section>
  )
}
