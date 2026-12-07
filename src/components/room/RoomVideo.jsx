import { Film, Hourglass, Repeat } from 'lucide-react'
import { memo, useMemo, useRef, useState } from 'react'
import { SyncedPlayer } from '@/components/room/SyncedPlayer'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { ChooseVideo } from '@/components/video/ChooseVideo'
import { useFullscreen } from '@/hooks/useFullscreen'
import { resolveSource } from '@/services/video/sources'

function EmptyState({ Icon, title, children }) {
  return (
    <div className="rounded-2xl border bg-linear-to-br from-violet-950/60 via-card to-card p-6 sm:p-8">
      <div className="mx-auto max-w-lg">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/15">
          <Icon className="size-6 text-brand" aria-hidden />
        </span>
        <h2 className="mt-4 text-lg font-medium">{title}</h2>
        {children}
      </div>
    </div>
  )
}

function ChangeVideoButton({ code }) {
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="lg" className="shrink-0">
          <Repeat aria-hidden />
          Change video
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change the video</DialogTitle>
          <DialogDescription>
            The new video replaces the current one for everyone in the room.
          </DialogDescription>
        </DialogHeader>
        <ChooseVideo code={code} onChosen={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

/**
 * The main area of the room: the video everyone is watching, or the way to choose one.
 *
 * @param playback   the room's playback state (room.playback): its video, and where it is playing
 * @param canControl whether this viewer may choose the video and control its playback
 * @param connected  whether the room's live connection is up
 *
 * Memoized: the room page re-renders whenever someone comes or goes; the video only cares when
 * its own props change.
 */
export const RoomVideo = memo(function RoomVideo({ code, playback, canControl, connected }) {
  // What goes full screen: it stays when the video changes (the player inside starts afresh), and
  // so does knowing that it is full screen
  const stageRef = useRef(null)
  const fullscreen = useFullscreen(stageRef)
  const backendSource = playback?.source
  // A stable object for as long as the room is on the same video
  const source = useMemo(
    () => resolveSource(backendSource),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [backendSource?.type, backendSource?.url, backendSource?.videoId, backendSource?.title],
  )

  if (!source) {
    return canControl ? (
      <EmptyState Icon={Film} title="Choose something to watch">
        <p className="mt-1 mb-6 text-muted-foreground">Everyone in the room will get the video.</p>
        <ChooseVideo code={code} />
      </EmptyState>
    ) : (
      <EmptyState Icon={Hourglass} title="Waiting for the host to choose a video">
        <p className="mt-1 text-muted-foreground">It will appear here as soon as they pick one.</p>
      </EmptyState>
    )
  }

  return (
    <div>
      <div
        ref={stageRef}
        className="[&:fullscreen]:flex [&:fullscreen]:flex-col [&:fullscreen]:bg-black"
      >
        <SyncedPlayer
          key={source.key}
          code={code}
          source={source}
          playback={playback}
          canControl={canControl}
          fullscreen={fullscreen}
        />
      </div>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{source.title ?? 'Untitled video'}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {!connected
              ? 'Not connected: play, pause and seek work again once the connection is back.'
              : canControl
                ? 'Everyone watches together: play, pause and seek apply to the whole room.'
                : 'Everyone watches together. Only the host can play, pause and seek.'}
          </p>
        </div>
        {canControl && <ChangeVideoButton code={code} />}
      </div>
    </div>
  )
})
