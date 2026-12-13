import { Film, Hourglass, Repeat } from 'lucide-react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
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
import { PLAYER_KIND, resolveSource, videoName } from '@/services/video/sources'

function EmptyState({ Icon, title, children }) {
  return (
    <div className="rounded-[1.25rem] border-2 border-dashed border-white/15 p-6 sm:p-10">
      <div className="mx-auto max-w-lg">
        <span className="flex size-12 items-center justify-center rounded-full bg-white/[0.07]">
          <Icon className="size-6 text-brand" aria-hidden />
        </span>
        <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight">{title}</h2>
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
const AMBIENT_FRAME_MS = 500

/**
 * The video's own light around the player: its picture, tiny and blurred far behind it. A file's
 * frames are drawn onto a small canvas twice a second (drawing a video from another address onto a
 * canvas is allowed; only reading its pixels is not, and nothing here reads them). A YouTube
 * player cannot be drawn: its thumbnail stands in.
 */
function VideoAmbient({ stageRef, source }) {
  const canvasRef = useRef(null)
  const thumbnail =
    source.kind === PLAYER_KIND.youtube && source.videoId
      ? `https://i.ytimg.com/vi/${source.videoId}/hqdefault.jpg`
      : null

  useEffect(() => {
    if (thumbnail) {
      return undefined
    }
    // The picture last drawn: a paused video is not drawn again (redrawing makes the browser
    // blur the light anew, which a busy device feels)
    let drawnAt = null
    const draw = () => {
      const video = stageRef.current?.querySelector('video')
      const canvas = canvasRef.current
      // HAVE_CURRENT_DATA: a frame to draw
      if (!video || !canvas || video.readyState < 2 || video.currentTime === drawnAt) {
        return
      }
      try {
        canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
        drawnAt = video.currentTime
      } catch {
        // No frame yet: the next tick tries again
      }
    }
    draw()
    const timer = setInterval(draw, AMBIENT_FRAME_MS)
    return () => clearInterval(timer)
  }, [stageRef, thumbnail])

  return (
    <div
      aria-hidden
      // 114% of the player, drawn at a tenth of that and scaled up ten times: a small blur is
      // cheap, and the light is redrawn as the video plays (see RoomAmbient)
      className="pointer-events-none absolute -top-[7%] -left-[7%] -z-10 size-[11.4%] origin-top-left scale-[10]"
    >
      <div
        // Dimmed: a bright picture must not wash out the words around the player
        className="size-full opacity-55 blur-[7px] brightness-[0.7] saturate-[1.3]"
      >
        {thumbnail ? (
          <img
            src={thumbnail}
            alt=""
            referrerPolicy="no-referrer"
            className="size-full object-cover"
          />
        ) : (
          <canvas ref={canvasRef} width={32} height={18} className="size-full" />
        )}
      </div>
    </div>
  )
}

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
        className="relative [&:fullscreen]:flex [&:fullscreen]:flex-col [&:fullscreen]:bg-black"
      >
        {!fullscreen.isFullscreen && <VideoAmbient stageRef={stageRef} source={source} />}
        <SyncedPlayer
          key={source.key}
          code={code}
          source={source}
          playback={playback}
          canControl={canControl}
          fullscreen={fullscreen}
        />
      </div>

      <div className="mt-7 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="line-clamp-2 font-display text-4xl leading-none font-extrabold tracking-[-0.035em] text-balance break-words">
            {videoName(backendSource)}
          </h2>
          <p className="mt-2.5 text-sm text-muted-foreground">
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
