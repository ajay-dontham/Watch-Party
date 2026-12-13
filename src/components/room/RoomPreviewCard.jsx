import { VideoFrameArt } from '@/components/experience/PartyArt'
import { TrackCover } from '@/components/music/TrackArtwork'
import { ROOM_TYPE } from '@/constants/rooms'

/** What the room is doing, in a line: what plays and how many are in it. */
function activityOf(preview) {
  const count = preview.participantCount ?? 0
  const playing = preview.nowPlaying?.title
  if (preview.type === ROOM_TYPE.music) {
    return playing ? `${playing} is playing · ${count} listening` : `${count} in the room`
  }
  return playing ? `Watching ${playing} · ${count} watching` : `${count} in the room`
}

/**
 * The room a code opens, seen before joining it: its picture (the song's cover, or a video's
 * frame), its name, and what it is doing. Nothing until it is known (see useRoomPreview).
 *
 * @param lead the line above the name ("You're joining")
 */
export function RoomPreviewCard({ preview, lead = 'You’re joining' }) {
  if (!preview) {
    return null
  }
  const music = preview.type === ROOM_TYPE.music
  const playing = preview.nowPlaying
  return (
    <div role="status" className="flex items-center gap-4">
      {music ? (
        <TrackCover
          track={{
            id: preview.code,
            title: playing?.title ?? preview.name,
            artist: playing?.artist,
            artworkUrl: playing?.artworkUrl,
          }}
          className="size-[4.5rem] shrink-0 rounded-sm shadow-[0_14px_30px_-10px] shadow-black ring-1 ring-white/10"
        />
      ) : (
        <VideoFrameArt className="aspect-video w-28 shrink-0 rounded-lg shadow-[0_14px_30px_-10px] shadow-black" />
      )}
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{lead}</p>
        <p className="truncate font-display text-2xl font-extrabold tracking-tight">
          {preview.name}
        </p>
        <p className="truncate text-sm text-muted-foreground">
          {preview.hostName && `${preview.hostName} is hosting · `}
          {activityOf(preview)}
        </p>
      </div>
    </div>
  )
}
