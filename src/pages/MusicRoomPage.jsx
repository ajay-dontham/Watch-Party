import { useEffect } from 'react'
import { FormError } from '@/components/common/FormFeedback'
import { PageTitle } from '@/components/common/PageTitle'
import { MusicPanels } from '@/components/music/MusicPanels'
import { MusicStage } from '@/components/music/MusicStage'
import { QueuePanel } from '@/components/music/QueuePanel'
import { TrackCover } from '@/components/music/TrackArtwork'
import { LeaveRoomButton } from '@/components/room/LeaveRoomButton'
import { RoomAmbient } from '@/components/room/RoomAmbient'
import { RoomGate } from '@/components/room/RoomGate'
import { RoomInvite } from '@/components/room/RoomInvite'
import { ConnectionIndicator, RoomNotices } from '@/components/room/RoomStatus'
import { ROOM_TYPE } from '@/constants/rooms'
import { trackHue } from '@/features/music/musicState'
import { musicPermissions, rulesOf } from '@/features/music/permissions'
import { useArtworkHue } from '@/features/music/useArtworkHue'
import { useMusicController } from '@/features/music/useMusicController'
import { musicRoomPath } from '@/routes/paths'
import { PLAYER_STATUS } from '@/services/video/playerState'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'

/** The room's colour when nothing is playing: a warm coral. */
const RESTING_HUE = 32

const isActive = (status) => status === PLAYER_STATUS.playing || status === PLAYER_STATUS.buffering

/** The song's cover, blurred huge behind the room; it drifts while the music plays. */
function MusicAmbient({ track }) {
  const playing = useMusicPlayerStore((state) => isActive(state.player.status))
  return (
    <RoomAmbient playing={playing}>
      {track ? <TrackCover track={track} /> : <span className="bg-room-accent/50" />}
    </RoomAmbient>
  )
}

/**
 * A music room: the song that is playing is the hero (its cover, title and controls), with its
 * lyrics, the chat and the people beside it, and what comes next below. The room takes its
 * colours from the song: its cover, blurred behind everything, and its hue for the play button
 * and the progress bar (read from the artwork when its host allows, otherwise the song's own).
 */
function MusicRoom({ room, user, isHost, connection, hostAway, leaveRoom, experience }) {
  const controller = useMusicController(room)
  const permissions = musicPermissions(room, user.id)
  const { canControl } = permissions
  const artworkHue = useArtworkHue(controller.track?.artworkUrl ?? null)
  const hue = controller.track ? (artworkHue ?? trackHue(controller.track)) : RESTING_HUE

  // Nothing of this room's player is left behind once the room is left
  useEffect(() => () => useMusicPlayerStore.getState().reset(), [])

  return (
    <div
      // Clipped at the screen's sides: a spinning record's turned box (its corners are see-through)
      // and the light behind the room are never scrolled to
      className="relative isolate overflow-x-clip"
      style={{
        '--track-hue': hue,
        '--room-accent': 'oklch(0.75 0.15 var(--track-hue))',
        '--room-accent-foreground': 'oklch(0.2 0.05 var(--track-hue))',
        transition: '--track-hue 1.2s ease',
      }}
    >
      <MusicAmbient track={controller.track} />
      <div className="relative mx-auto max-w-7xl px-4 py-6 sm:px-8 lg:py-10">
        <PageTitle>{room.name}</PageTitle>
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.2em] text-brand uppercase">
              {experience.roomLabel}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
              <h1 className="font-display text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">
                {room.name}
              </h1>
              <ConnectionIndicator connection={connection} />
            </div>
            <p className="mt-1.5 text-muted-foreground">
              Hosted by {isHost ? 'you' : room.hostName}. {rulesOf(room)}
            </p>
          </div>
        </header>

        <div className="mt-5 empty:hidden">
          <RoomNotices
            connection={connection}
            hostAway={hostAway}
            isHost={isHost}
            party={experience.party}
          />
        </div>

        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_24rem] xl:gap-14">
          <MusicStage
            code={room.code}
            music={controller.music}
            participants={room.participants}
            userId={user.id}
            controller={controller}
            canControl={canControl}
            canAdd={permissions.canAdd}
          />
          <MusicPanels room={room} user={user} controller={controller} />
        </div>

        <div className="mt-14 grid gap-10 lg:grid-cols-[minmax(0,1fr)_24rem] xl:gap-14">
          <QueuePanel
            code={room.code}
            queue={controller.queue}
            currentTrackId={controller.track?.id ?? null}
            permissions={permissions}
            onSelect={controller.actions.select}
          />
          <aside className="min-w-0 space-y-4">
            <section
              aria-label="Invite friends"
              className="rounded-3xl border bg-white/[0.04] p-5 backdrop-blur-md"
            >
              <RoomInvite
                code={room.code}
                path={musicRoomPath(room.code)}
                party={experience.party}
              />
            </section>
            <FormError>{leaveRoom.error?.message}</FormError>
            <LeaveRoomButton
              isHost={isHost}
              onLeave={() => leaveRoom.mutate()}
              pending={leaveRoom.isPending}
              party={experience.party}
            />
          </aside>
        </div>
      </div>
    </div>
  )
}

export function MusicRoomPage() {
  return <RoomGate type={ROOM_TYPE.music}>{(props) => <MusicRoom {...props} />}</RoomGate>
}
