import { CircleAlert, Play, Radio } from 'lucide-react'
import { memo, useMemo } from 'react'
import { ExperienceArt } from '@/components/experience/ExperienceArt'
import { AddSongDialog } from '@/components/music/AddSongDialog'
import { MusicProgress, MusicVolume, TransportControls } from '@/components/music/MusicControls'
import { MusicPlayerHost } from '@/components/music/MusicPlayerHost'
import { MusicVisualizer } from '@/components/music/MusicVisualizer'
import { NowPlayingArtwork } from '@/components/music/TrackArtwork'
import { Button } from '@/components/ui/button'
import { ROOM_TYPE } from '@/constants/rooms'
import { creditsOf, providerLabel } from '@/features/music/musicState'
import { lastChangedBy } from '@/features/music/musicSync'
import { canPlay } from '@/services/music/createMusicPlayer'
import { MUSIC_PLAYER_KIND, resolveTrackSource } from '@/services/music/musicSources'
import { SOCKET_STATUS } from '@/services/websocket/roomSocket'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'
import { useRoomStore } from '@/stores/roomStore'

/** What went wrong with the player, if anything. */
function PlayerProblem() {
  const error = useMusicPlayerStore((state) => state.player.error)
  if (!error) {
    return null
  }
  return (
    <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-destructive">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      {error}
    </p>
  )
}

/**
 * The room is playing, but this browser will not start the sound before the listener clicks
 * (browsers do that to pages that have not been clicked yet, and to some embedded players).
 */
function JoinPlayback() {
  const blocked = useMusicPlayerStore((state) => state.blocked)
  // Always there, so that a screen reader says so when the request appears in it
  return (
    <div role="status">
      {blocked && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-fuchsia-400/30 bg-fuchsia-500/10 px-4 py-3 motion-safe:animate-in motion-safe:fade-in">
          <p className="text-sm text-foreground">
            The room is playing. Your browser needs a click before it plays the sound.
          </p>
          <Button size="sm" onClick={() => useMusicPlayerStore.getState().controls?.resume()}>
            <Play className="fill-current" aria-hidden />
            Listen with the room
          </Button>
        </div>
      )}
    </div>
  )
}

/** That everyone hears the same moment, and who changed the playback last. */
function SyncLine({ music, participants, userId, connected }) {
  if (!connected) {
    return null
  }
  const who = lastChangedBy(music, participants, userId)
  return (
    <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
      <Radio className="size-3.5 shrink-0 text-fuchsia-300" aria-hidden />
      <span className="truncate">
        {music.playing ? 'Playing' : 'Paused'} for everyone in the room
        {who && ` · last change by ${who}`}
      </span>
    </p>
  )
}

function NothingPlaying({ code, canAdd }) {
  return (
    <div className="relative grid items-center gap-6 p-5 sm:p-7 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
      <ExperienceArt
        type={ROOM_TYPE.music}
        className="aspect-square w-full max-w-72 justify-self-center rounded-2xl"
      />
      <div>
        <p className="text-xs font-semibold tracking-[0.2em] text-fuchsia-300 uppercase">
          Now playing
        </p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight">Nothing yet</h2>
        <p className="mt-2 max-w-md text-muted-foreground">
          {canAdd
            ? 'Songs added to the queue play here, for everyone in the room at the same moment.'
            : 'When the host adds a song, it plays here for everyone at the same moment.'}
        </p>
        {canAdd && (
          <div className="mt-5">
            <AddSongDialog code={code} size="lg" />
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * The heart of the music room: the song that is playing, its cover, an equalizer that moves with
 * it, where it is, and the controls. The song's player runs inside (see MusicPlayerHost).
 *
 * @param code         the room's code
 * @param music        the room's music state
 * @param participants the people in the room (to name who changed the playback last)
 * @param userId       this listener
 * @param controller   from useMusicController: the track and what the controls do
 * @param canControl   whether this listener may play, pause, seek and skip
 * @param canAdd       whether this listener may add songs (offered when nothing is playing)
 *
 * Memoized: the room around it renders again when people come and go or the connection changes;
 * this only for its own props. The song's player inside only when the song or its music changes.
 */
export const MusicStage = memo(function MusicStage({
  code,
  music,
  participants,
  userId,
  controller,
  canControl,
  canAdd,
}) {
  const { track, actions, hasNext, refusal } = controller
  const connected = useRoomStore((live) => live.connection === SOCKET_STATUS.connected)
  // What the room's controls do goes over the connection: nothing to do without one
  const canAct = canControl && connected
  // The same object for as long as the song is the same, so the (memoized) player host is not
  // rendered again for nothing
  const source = useMemo(() => (track ? resolveTrackSource(track) : null), [track])

  if (!track) {
    return (
      <section aria-label="Now playing" className="overflow-hidden rounded-3xl border bg-card">
        <NothingPlaying code={code} canAdd={canAdd} />
      </section>
    )
  }

  const playable = canPlay(source)
  const credits = creditsOf(track)
  // YouTube's and Spotify's players show themselves (and the song's picture) instead of the cover
  const shownPlayer =
    playable &&
    (source.kind === MUSIC_PLAYER_KIND.youtube || source.kind === MUSIC_PLAYER_KIND.spotify)
  const spotify = playable && source.kind === MUSIC_PLAYER_KIND.spotify

  return (
    <section
      aria-label="Now playing"
      className="relative overflow-hidden rounded-3xl border bg-card"
    >
      {/* The song's own light */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-1/2 -left-1/4 size-[90%] rounded-full blur-3xl"
        // Soft enough that grey text over it stays readable whatever the song's colour
        // (measured: at 0.25 an olive song took small grey text below 4.5:1)
        style={{ background: 'oklch(0.55 0.2 var(--track-hue) / 0.16)' }}
      />
      <div
        className={`relative grid items-center gap-6 p-5 sm:p-7 ${
          shownPlayer ? '' : 'md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]'
        }`}
      >
        <div>
          {playable && (
            <MusicPlayerHost
              key={source.key}
              code={code}
              source={source}
              track={track}
              music={music}
              canControl={canControl}
            />
          )}
          {!shownPlayer && <NowPlayingArtwork track={track} />}
          {spotify && (
            <p className="mt-2 text-xs text-muted-foreground">
              Spotify plays whole songs for listeners signed in to Spotify Premium in this browser,
              and a 30-second preview for everyone else. It plays at your device&apos;s volume.
              YouTube Music links and uploaded songs always play in full.
            </p>
          )}
        </div>

        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-xs font-semibold tracking-[0.2em] text-fuchsia-300 uppercase">
            Now playing
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-medium tracking-normal text-foreground/90 normal-case">
              {providerLabel(track)}
            </span>
          </p>
          <h2 className="mt-2 line-clamp-2 text-2xl font-semibold tracking-tight text-balance break-words sm:text-3xl">
            {track.title}
          </h2>
          {credits && <p className="mt-1 truncate text-muted-foreground">{credits}</p>}
          {track.addedByName && (
            <p className="mt-1 truncate text-sm text-muted-foreground">
              Added by {track.addedByName}
            </p>
          )}
          {!playable && (
            <p role="status" className="mt-3 text-sm text-warning">
              This song can&apos;t be played here yet.
            </p>
          )}
          <PlayerProblem />
          {playable && (
            <SyncLine
              music={music}
              participants={participants}
              userId={userId}
              connected={connected}
            />
          )}
          {playable && <JoinPlayback />}

          <MusicVisualizer className="mt-5" />
          <div className="mt-4">
            <MusicProgress
              onSeek={actions.seek}
              canControl={canAct && playable}
              fallbackDurationS={(track.durationMs ?? 0) / 1000}
            />
          </div>

          <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <span />
            <TransportControls
              actions={actions}
              hasNext={hasNext}
              canControl={canAct}
              canPlayTrack={playable}
            />
            <div className="justify-self-end">
              <MusicVolume available={!playable || source.volumeControl !== false} />
            </div>
          </div>
          {refusal && (
            <p role="alert" className="mt-3 text-center text-sm text-destructive">
              {refusal}
            </p>
          )}
          {!canControl && (
            <p className="mt-3 text-center text-sm text-muted-foreground">
              Only the host controls the music. The volume is yours.
            </p>
          )}
        </div>
      </div>
    </section>
  )
})
