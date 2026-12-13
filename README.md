# Watch Party frontend

React frontend for the Watch Party backend (`../watch-party-backend`). Friends create or join a room,
pick a video and watch it together in sync.

The backend contract this app is built against is documented in `../watch-party-backend/API.md`.

## Run it

Requirements: Node.js 20.19+ (or 22.12+) and the backend running on `http://localhost:8080`.

```bash
npm install
cp .env.example .env.local   # Windows: copy .env.example .env.local
npm run dev                  # http://localhost:5173
```

| Command                 | What it does                                                 |
| ----------------------- | ------------------------------------------------------------ |
| `npm run dev`           | Dev server with hot reload                                   |
| `npm run build`         | Production build into `dist/`                                |
| `npm run preview`       | Serves the production build locally                          |
| `npm run lint`          | ESLint                                                       |
| `npm run format`        | Formats the code with Prettier (`format:check` only reports) |
| `npm test`              | Unit and component tests (Vitest + React Testing Library)    |
| `npm run test:watch`    | The same, re-running on every change                         |
| `npm run test:coverage` | The same, with a coverage report in `coverage/`              |
| `npm run test:e2e`      | End-to-end tests in a real browser (Playwright, Chromium)    |
| `npm run test:e2e:all`  | The same in Chromium, Firefox and WebKit                     |

The end-to-end tests build the app and serve that build on port 5180, with the backend faked at the
network level (`e2e/support/fakeBackend.js`), so they need nothing else running. The first time,
install their browsers with `npx playwright install` (or only `npx playwright install chromium`).

## Configuration

| Variable            | Meaning                                                        |
| ------------------- | -------------------------------------------------------------- |
| `VITE_API_BASE_URL` | Base URL of the backend. The WebSocket URL is derived from it. |

`VITE_` variables are compiled into the browser bundle, so they must never hold secrets.

## Stack

React 19, Vite, React Router, Tailwind CSS 4, shadcn/ui (Radix), Lucide icons, Zustand, TanStack Query,
Axios, React Hook Form + Zod, @stomp/stompjs, hls.js. JavaScript only.

- Imports use the `@/` alias for `src/` (`import { Button } from '@/components/ui/button'`).
- `src/components/ui/` holds shadcn/ui components. Add more with `npx shadcn@latest add <name>`;
  they are kept exactly as generated.
- Theme colors are CSS variables in `src/styles/globals.css`. The app is always dark: near-black,
  cream text and buttons (`--primary` is cream), a warm label colour (`--brand`), and each room's
  own colour (`--room-accent`, from its content). Headings use Bricolage Grotesque
  (`@fontsource-variable/bricolage-grotesque`, `font-display`).

## Status

Built in ten phases, all done:

- **Phase 1**: project scaffold, environment configuration, backend connection check.
- **Phase 2**: dependencies, Tailwind and shadcn/ui theme, linting and formatting, unit and
  end-to-end test setup.
- **Phase 3**: routing, the site layout (header, footer, mobile menu), the home page, and the
  not-found and error pages.
- **Phase 4**: sign in, account creation, guest entry, sign out, staying signed in, and pages that
  require being signed in.
- **Phase 5**: creating a room, joining by code or invite link, the room page (details, invite,
  who is in the room), leaving, and ending the watch party as host.

- **Phase 6**: the live WebSocket connection of the room page: people joining and leaving as it
  happens, the host going away (with a countdown) and coming back, the room closing, and
  reconnecting by itself.

- **Phase 7**: the video player and choosing the room's video: paste a link (a video file, an HLS
  stream or YouTube) or upload a file. Everyone in the room gets the chosen video.

- **Phase 8**: synchronized playback: play, pause and seek apply to everyone in the room, people
  who join late or reconnect land at the right place, and the players stay together while the video
  runs.

- **Phase 9**: chat: the room's conversation next to the video, with what was said before you
  joined, and messages that could not be sent marked as such.

- **Phase 10**: pages downloaded on demand, a name for the browser tab on every page, keyboard focus
  that follows navigation, an error page for code that fails to download, tests for what was not
  covered, an audit of every screen for size and accessibility, and the same tests in Firefox and
  WebKit.

**Music Party** (music rooms beside video rooms) is being built in further phases:

- **Music phase 2**: video rooms and music rooms. The home page offers a Video Party and a Music
  Party, a room is created as one or the other, music rooms open at `/music/{code}`, a room opened at
  the other type's address is sent to its own, and entering a room shows a short video- or
  music-themed transition. The music room has its people, chat, invite and leave; its player comes
  in the next phases.
- **Music phase 3**: the music room's player. The song that is playing with its cover (a record
  slides out and spins while it plays), an equalizer, the progress bar, previous / play-pause /
  next, and the listener's own volume (kept between visits). Beside it, tabs for the queue, the
  lyrics and the people. The room's light takes the song's colour. For now the controls act on the
  listener's own player and songs come only from the room's details: adding songs and
  synchronized playback come next.
- **Music phase 4**: songs from links. "Add song" looks a pasted link up as it is typed (YouTube,
  YouTube Music, Spotify, or a link to an audio file) and shows the song, then adds it to the room's
  shared queue, which everyone sees change live. YouTube and YouTube Music play in YouTube's player
  and Spotify in Spotify's own player, both shown in the room; JioSaavn and Apple Music links are
  explained (with a way to open them there) instead of added.
- **Music phase 5**: uploading songs. "Add song" has an "Upload a file" tab: MP3, M4A, AAC, WAV,
  FLAC, OGG or Opus up to 500 MB, chosen or dropped. The page reads the song's title, artist and
  album from the file's own tags and its length from the browser's decoder (and warns when this
  browser cannot play it), then uploads the file as it is, in chunks with their SHA-256, with
  progress, speed, cancel and retry. The song joins the queue for everyone and plays from the
  original file.
- **Music phase 6**: synchronized playback. Play, pause, seek, next, previous and a song picked
  from the queue happen for the whole room; everyone hears the same moment, also after joining
  mid-song or a dropped connection. The end of a song moves the room on (and stays paused after
  the last one). A listener whose browser wants a click first gets "Listen with the room"; the
  stage says who changed the playback last; the people tab shows who is buffering.
- **Music phase 7**: lyrics. The lyrics tab shows the song's lyrics from LRCLIB, credited: timed
  lyrics light the line being sung as the room's song plays (also after a seek or a change of
  song), plain lyrics are shown as they are, an instrumental says so. When none are found the
  listener can search by another title or artist; when the service does not answer, try again.
- **Music phase 8**: animation and polish. Pages fade in; the home page has drifting lights, a
  staggered introduction, cards that follow the pointer, gleaming buttons, and copy for both
  parties (features, steps, a way into either party at the end, the footer); a loading bar shows
  while the next page downloads; the room entry scenes gained a progress bar and, for music,
  sound waves. All of it stands still for people who ask for reduced motion.
- **Music phase 9**: managing the queue. A music party says who may add songs, apart from who
  controls the music (so everyone can suggest songs while only the host plays them). The host
  moves songs up and down and removes any; others remove the songs they added (the one playing
  only if they may control the music). Removing an uploaded song asks first, since its file goes
  with it. Every change reaches everyone in the room at once.
- **Music phase 10**: review and hardening. Play, pause and seek messages no longer carry the
  whole queue; lyrics of the next song wait for that song's own player; a song's end is reported
  again after a dropped connection; one room request per reconnection instead of two; an upload
  keeps going when the dialog is asked to close or the other tab is shown; stale "Buffering"
  badges go; the page behind a room's entry scene cannot be reached with the keyboard.
- **New look ("Option A")**: the content colours each room. A music room is lit by its song's cover,
  blurred behind it (`RoomAmbient`), takes the cover's colour (`useArtworkHue`, or a colour from the
  song when it has no cover), and shows the title large, the record sliding out of its sleeve, and
  lyrics, chat and people as tabs, with the line being sung filling in as it is sung. A video room is
  lit by its own picture (`VideoAmbient`). The home page, the sign-in pages (tabs for the three ways in),
  creating a party (picture cards) and joining (one large code box) follow the same style.
- **A room before joining it**: signing in on the way to a room's link, or typing a whole code on
  the join page, shows which room it is ("You’re joining Sunday chill · Neon Tide is playing · 3
  listening", `RoomPreviewCard`, from the public `GET /api/rooms/{code}/preview`, `useRoomPreview`).
- **A Spotify song from YouTube**: when the server has a YouTube key, a pasted Spotify link comes
  with the same song on YouTube (up to three versions, the first picked), which everyone hears in
  full; "Keep Spotify’s preview" adds the Spotify link as before.

## How music rooms work

- A music room's songs and playback arrive in the room's details as `room.music` (the queue, the
  current song, and where it is: `src/features/music/musicState.js`).
- **One player per song, never replaced by anything else.** `MusicPlayerHost` runs the current
  song's player and is keyed by the song: the queue, lyrics and people tabs, chat messages and
  people coming and going never touch it, so the music never stops or restarts because of them.
- The player reports its position several times a second into a store
  (`src/stores/musicPlayerStore.js`), not React state: only what shows the position (the progress
  bar, the lyrics) renders again with every tick, not the whole room.
- Uploads and audio links play in an `<audio>` element, from the original file (range requests),
  with nothing in between: the equalizer is drawn from the player's state, not from the sound, so
  no audio processing (and no resampling) is ever added. Music players follow the same contract
  as the video players (`src/services/video/playerState.js`); providers that need their own
  player are added in `src/services/music/createMusicPlayer.js`.
- **Synchronized playback** works as in video rooms, reusing the same engine
  (`features/playback/playbackSync.js` through `useSyncedPlayback`, which takes the music
  destination, the song's id for every command, and whether the player's speed can be nudged).
  `MusicPlayerHost` runs it for the current song: the player follows the room's state, where the
  song is by now by the server's clock, corrected by playing up to 10% faster or slower (an
  `<audio>` element) or by seeking (YouTube's and Spotify's players). Play, pause and seek go to
  `/app/rooms/{code}/music/playback` with the song and the `playbackVersion` they were made from;
  a change of song (`useMusicController`) goes to `/music/track`, and nothing changes on screen
  before the room's new state arrives. The player also tells the room when its song ended
  (`/music/ended`, from listeners who may control the room; the server moves on once) and when it
  waits for data for more than a second (`/music/buffering`). On every (re)connection the page
  subscribes to `/app/rooms/{code}/music`, answered with the state as it is (`MUSIC_STATE_SYNC`).
  Destinations and event types are in `features/music/musicSync.js`.
- **Songs from links** (`AddSongDialog`): the backend recognises the link, asks the provider's
  official metadata endpoint about it, and says whether it can be played here
  (`POST /api/rooms/{code}/music/resolve`); adding it (`/music/queue`) is checked again on the
  server. Changes arrive for everyone on `/topic/rooms/{code}/music` with the complete state, and
  `features/music/musicCache.js` keeps the newest (by `queueVersion` and `playbackVersion`). A play,
  pause, seek or change of song arrives as the playback alone (`playback`, without the queue), merged
  into the cached music; one that goes with a newer queue than the page has means a change was
  missed, and the room is asked for again. The room's details, when they arrive, keep the newer of
  their music and the cached one (`useRoom`), so a slow answer never takes the room back.
- **Who may do what** is worked out in one place, `features/music/permissions.js`, from the room's
  `playbackControl` and `queueControl` (a music room's "who can add songs", chosen on the create
  page; a room without it follows `playbackControl`, as before). It only decides what is shown:
  the backend checks every action itself.
- **Managing the queue** (`QueuePanel`, `features/music/useQueueEditing.js`): "Move … up/down"
  sends where the song goes as the song it goes after (or the top), so others' changes at the
  same moment cannot misplace it; "Remove …" removes (an upload asks first). One change at a
  time: the buttons wait for the answer, which is put in the cached room at once; a song that
  was already removed is not an error. Each row that plays a song is named "Play <title>", the
  words it shows; who added it and its length are its description.
- **Players by provider** (`src/services/music/`): an `<audio>` element for files and audio links;
  the video rooms' YouTube player, unchanged, for YouTube and YouTube Music (shown, at least
  200 by 200 pixels, as YouTube requires); Spotify's embed through its iFrame API
  (`spotifyPlayer.js`, written against the real embed's measured behaviour: updates once a second,
  a 30-second preview for listeners not signed in to Spotify, no volume control). JioSaavn and Apple
  Music cannot be played: neither offers other sites a way to.
- **Uploading songs** (`UploadSongForm`, `useUploadSong`): the video uploads' chunked uploader
  (`services/api/chunkedUpload.js`) with `target: 'music'` and `verifyChunks`: every chunk carries
  its SHA-256 (`Content-Digest`), which the server checks; a damaged chunk is sent again. Tags are
  read by `features/music/audioTags.js` (ID3v2, FLAC and Ogg Vorbis comments, MP4 atoms, WAV INFO)
  from the small parts of the file where they live; the length and whether this browser plays the
  file come from an `<audio>` element (`audioMetadata.js`). Nothing about the file is changed.
- **Lyrics** (`LyricsPanel`, `features/music/lyrics.js`): looked up from the backend
  (`GET /api/rooms/{code}/music/lyrics/{trackId}`, which asks LRCLIB and keeps the answer) when
  the lyrics tab is first opened for a song, with TanStack Query. A song that does not know its
  length waits for its player to measure it, so the backend can find lyrics timed for this very
  recording (not Spotify's, whose player may only know a 30-second preview). `LyricsView` shows
  timed lyrics (the line being sung lit and kept in view, read from the player's position, so they
  follow the room), plain lyrics (never made to look timed), an instrumental, none (with a search
  by another name, for this listener only), or a failed lookup (with "Try again").
  A Spotify song gives only its title: the backend matches it to the artist who clearly has a song
  of that title on LRCLIB, and the panel says so ("Matched by the song’s title: …’s song. Not this
  song?", which opens the search). While Spotify plays its 30-second preview (not signed in to
  Premium), timed lyrics are shown as words that do not follow along (`useLyricsFollowAlong`): the
  preview is not necessarily the song’s start.
- Reduced motion: the record, the equalizer and every transition stand still.

## How the app is loaded

- **Only the home page comes with the app.** The room (video players, chat, live connection) and the
  forms are downloaded when someone goes there (`src/routes/pages.js`), and hls.js only when a
  stream is played. A first visit downloads about 155 kB of JavaScript (compressed) instead of 232.
- Once the first page is on screen and the browser is idle, the other pages are fetched in the
  background, so going to them later does not wait for a download.
- While a page's code is on its way the layout shows a loader (an equalizer, `PageSpinner`), or,
  when the code is needed for a navigation, the page that was there stays and a slim bar runs
  along the top of the window (`PageLoadingBar`, told by `pageDownloads` in
  `src/routes/lazyPage.jsx`; downloads made ahead of time do not count). If it cannot be
  downloaded (no connection, or a new release replaced the files this tab knows about), the error
  page says so and offers a reload (`src/pages/RouteErrorPage.jsx`).
- Every page names the browser tab ("Sign in · Watch Party", or the room's name), and going to
  another page moves the keyboard focus to it.

## How the app moves

- **CSS only**: keyframes in `src/styles/globals.css` (`ambient-drift`, `party-float`, `sun-rise`,
  `record-out`, `equalizer`, `progress`) and `tw-animate-css`, which was already there; no animation
  library. They animate `transform` and `opacity` (cheap for the browser), and every one is behind
  `motion-safe:`: with reduced motion asked for, nothing moves, and loaders become still bars.
- **Pages** fade in when the address changes (`AppLayout`: opacity only, since a transform would
  move what a page fixes to the screen; `/#section` links do not count).
- **Home page**: soft colours bloom behind the hero; its lines come in one after another beside a
  collage of covers, a record and a video frame floating at a tilt (`PartyArt`); the two party
  cards and the steps follow.
- **Music room**: the blurred cover drifts slowly while the song plays; the record slides out of its
  sleeve and spins (paused with the song); the line being sung fills in from left to right.
- **The rooms' light is made cheaply** (`RoomAmbient`, `VideoAmbient`), measured on a playing music
  room: it is blurred at a tenth of its size and scaled up, the drift moves it in four steps a
  second, and the grain is drawn plainly, not blended. Chromium went from 45 to 60 frames a second,
  Firefox from 8 to 52 and WebKit from 6 to 19 (Playwright's browsers, drawing without a graphics
  card). `will-change` on the drifting light made Chromium far slower (8): it is not used.
- **Entering a room**: `RoomEntryOverlay`, drawn straight into the page's body (so a page fading
  in cannot put it under the header): a video frame, or a cover whose record slides out and spins,
  glowing in its own colours, "Entering Video Room…" or "Entering Music Room…", and a progress bar,
  full once the room is ready.

## How rooms work

- A room is a **video room** (a watch party, at `/rooms/{code}`) or a **music room** (a music party,
  at `/music/{code}`), chosen when it is created. Rooms from a backend older than room types are video
  rooms. What differs between the two only in words lives in `src/features/rooms/experiences.js`.
- Opening a room page joins the room (the backend ignores a repeated join), so an invite link works
  for someone who has not joined yet. `useRoom` in `src/features/rooms/hooks.js` does this, saying
  which type the page shows: the backend refuses a room of the other type (409
  `ROOM_TYPE_MISMATCH`, with its real type) without joining it, and the page sends the viewer to
  the room's own address. `RoomGate` (`src/components/room/`) does all of this, and the entering,
  ended, full and not-found screens, for both kinds of room.
- Entering a room shows a short transition (`RoomEntryOverlay`) while the room loads underneath;
  it never holds the room back, and with reduced motion it is still and leaves at once.
- Room data is server state and lives in the TanStack Query cache, not in a store.
- After joining, the page opens a live connection and room events keep that cached room up to date.

## How the live connection works

- One connection per open room page: STOMP over a native WebSocket to the backend's `/ws`
  (`src/services/websocket/roomSocket.js`). The access token and room code travel in the STOMP
  CONNECT frame, never in the address.
- **The host's connection is what keeps a room open.** When the host's last tab closes or loses its
  connection, the backend waits 30 seconds and then closes the room. A host with the room open in
  several tabs is only "gone" when the last one closes. Leaving the room page counts as closing it.
- If the connection drops, it reconnects by itself every 2 seconds with a fresh token, then asks the
  backend for the room once to catch up on anything missed. It stops for good when the room has
  closed, the person has left, or they are signed out.
- `useRoomConnection` (`src/features/rooms/`) wires this to the page: participant events update the
  cached room; connection state, "host away" and "room ended" live in `src/stores/roomStore.js`.
- The connection itself is in that store too (`socket`), for features that send or listen on it:
  playback and chat. They add their own subscriptions with `socket.subscribe()`; a destination is
  subscribed to on the broker once, however many listeners it has.
- When the backend cannot act on a message (not allowed, not valid) it answers on
  `/user/queue/errors` with a reason, but not with which message it means. The answer comes right
  after that message, so `socket.onRefused(destination, handler)` gives it to whoever listens for
  the destination that was sent to last. That is how a refused chat message shows up in the chat
  and a refused play shows up under the player.

**Who is connected.** The room's details say for every participant whether they are connected
right now, and for the host until when the room stays open without them:

- Someone whose connection is gone (a closed tab, a lost network) is shown as "Away". The backend
  announces it as it happens (`PARTICIPANT_OFFLINE`, `PARTICIPANT_ONLINE`), and the details fetched
  after every (re)connection say the same for anyone who missed the announcement.
- Someone who stays away for longer than the backend's grace period (2 minutes by default) is
  removed, and their place is free. If that was this viewer, the page says so and offers
  "Rejoin the room".
- The host being away is known the same two ways, so someone who joins or reconnects while the host
  is already gone sees the warning and the countdown at once. The countdown is measured on the
  server's clock (`hostAwayFromRoom` in `src/features/rooms/roomEvents.js`), so a wrong clock on the
  viewer's device does not skew it.

## How video works

- **The room's video is server state.** It is `room.playback.source` in the cached room: set with
  `PUT /api/rooms/{code}/video` (a link) or `POST .../video/upload` (a file), and announced to the
  room on `/topic/rooms/{code}/playback`. Each state has a `version`; an older or repeated one is
  ignored (`src/features/playback/playbackCache.js`).
- **One player, several kinds of source.** `resolveSource()` (`src/services/video/sources.js`)
  turns the backend's source into what to play, and `createPlayer()` starts the matching player:

  | Source                 | Played by                                                |
  | ---------------------- | -------------------------------------------------------- |
  | Link to a video file   | the browser's `<video>` element (`html5Player.js`)       |
  | Link ending in `.m3u8` | hls.js feeding a `<video>`; Safari plays HLS itself      |
  | YouTube link           | YouTube's own player, through its IFrame API             |
  | Uploaded file          | `<video>`, streamed from the backend with Range requests |

  Every player follows one contract (`playerState.js`): it reports the same state object and takes
  the same commands. The controls and synchronization only know that contract. Supporting
  another kind of source means one new player file, one line in `createPlayer.js` and one case in
  `resolveSource()`.

- **Nothing is re-encoded or re-hosted.** A link is played from where it is, an upload is served
  back byte for byte, and the browser plays the source's own resolution, frame rate and audio.
  hls.js is not held down to the size of the player on screen. hls.js is loaded only when a stream
  is played.
- **YouTube stays YouTube.** The video plays inside YouTube's player (the `youtube-nocookie.com`
  one), nothing is downloaded, and a video whose owner disabled embedding shows YouTube's refusal as
  a message. The app's controls sit below the video for every source, because YouTube does not allow
  anything drawn over its player. YouTube also chooses the quality itself.
- **Whether a video plays depends on the browser and on the site it comes from**: the browser must
  support the format (MKV and MOV files often do not play in Chrome or Firefox), and an HLS stream
  must allow other sites to read it (CORS). When it cannot play, the player says why.
- **Uploads** are checked here before uploading (type, size up to 2 GB) and again by the backend,
  which also looks at the file's content. An upload is deleted when the room closes or another video
  is chosen. Its address works for anyone who has it while the room is open; that is how the
  backend is built, so the `<video>` element can load it without a token in the address.
- **Files over 8 MB go up in chunks** (`src/services/api/chunkedUpload.js`, the backend's
  `API.md`, section 2): three at a time, each the raw bytes of a `PUT`. A chunk is sent again after
  a network error, a server error, "too many at once" (429) or 30 seconds without progress; a
  refusal (400, 403, 404, 413) stops every chunk at once. Cancelling, or closing the form (its
  dialog, or someone else choosing a video meanwhile), stops the upload and tells the server, which
  deletes what arrived. An upload cut short by a closed tab or a lost connection is resumed from
  the chunks the server already has the next time the same file is chosen in the same room; if it
  had in fact finished, the result is used without sending anything again. Progress counts bytes as
  they leave, and the speed is measured over the last 5 seconds.
- Slider values are whole numbers (milliseconds, percent). A browser rounds a range input to its
  step, and React treats a value that comes back different as a change by the viewer.

## How synchronized playback works

The backend is the single source of truth. It keeps `{ playing, positionMs, playbackRate, updatedAt,
version }` for the room and sends the whole state to everyone after every change. Where the video
should be right now is `positionMs + (playing ? (serverNow - updatedAt) * playbackRate : 0)`.

- **The clock.** `updatedAt` is the server's time, so each device measures how far its own clock is
  off (`src/services/websocket/clockSync.js`): a few round trips after connecting, again every
  minute, keeping the fastest one. A viewer whose clock is ten minutes wrong still lands on the
  right frame.
- **Following the room** (`src/features/playback/playbackSync.js`). Whenever the room's state or the
  player changes, and once a second, the player is compared with where the room is:
  - paused: seek to the same picture;
  - playing and more than half a second off: seek;
  - playing and a little off: play up to 10% faster or slower until the difference is gone, which
    is smoother than a seek. YouTube's player has no fine speed control, so there the tolerance is
    one second.

  A seek on a slow connection leaves a player behind again by as long as it took to load. So a
  player is not seeked again while it is still loading, and the next seek aims that much ahead.

- **Sending what the viewer does.** Play, pause and seek are applied to the viewer's own player at
  once and sent to `/app/rooms/{code}/playback` as `{ playing, positionMs, version }`, `version`
  being the room state it was made from. Until the backend's answer is back, the viewer's action is
  what their player follows, so it never jumps back to the older state.
- **One command on its way at a time.** A second action before the first one's answer (a double
  click, play then seek, a dragged seek bar) waits for it, and only the latest one is then sent,
  made from the state that answer brought; commands are also at least 150 ms apart. So one viewer's
  commands never overtake each other, and the backend refuses a command only when someone else
  changed the room in the meantime ("Someone else changed the playback at the same moment."); the
  viewer then follows that change.
- **No echo.** What the page does to the player to follow the room is never sent out as a command.
  The viewer's actions come from the app's own controls, so nothing has to be guessed from the
  player's events. The one exception is a player that starts or stops on its own (a click inside
  YouTube's player, a media key): that counts as the viewer's action only when the page has not
  touched the player for a second and the tab is visible.
- **Who may control.** In a "host only" room, a guest's play and seek controls are switched off and
  anything their player does on its own is undone. The backend refuses their commands anyway; its
  reason is shown if that ever happens.
- **Without a connection**, play and seek are switched off: an action nobody else receives would
  split the room. After reconnecting, the page fetches the room and catches up.
- **Browsers that will not start a video without a click** (a page opened from an invite link or
  reloaded, and a video with sound): the player shows "Join playback" and, once clicked, joins the
  room where it is by then. Being held up this way is never sent to the room as a pause.
- **The end.** A video that has finished stays at its end for everyone; "Play again" restarts it
  for the room. A live stream has no position to agree on, so only play and pause are shared.
- Volume, mute and full screen are each viewer's own. Full screen applies to an element around the
  player, so it stays when someone changes the video.

`useSyncedPlayback` connects that logic to the room's connection and clock, and
`components/room/SyncedPlayer.jsx` to the player. The thresholds are in one place (`SYNC` in
`playbackSync.js`).

## How chat works

- **Messages are the backend's.** The page sends `{ text }` to `/app/rooms/{code}/chat`; the backend
  adds who and when, stores the message and broadcasts it to everyone, the sender included, on
  `/topic/rooms/{code}/chat`. The sender is never taken from what the page says.
- **History.** Subscribing to `/app/rooms/{code}/chat` is answered once with the room's recent
  messages (the backend keeps the last 100). That happens after every reconnection too, which is
  how messages missed while disconnected are caught up on. Each message is kept once, by its id.
- **Your own message** is shown at once as "Sendingâ€¦", and becomes a normal message when the room
  shows it back. If the backend refuses it, its reason is shown; if nothing comes back within 8
  seconds, it is marked as not delivered. Either way it can be sent again or removed.
- **Without a connection** you can keep writing; sending waits, and what you wrote is kept.
- **Text is text.** Messages are shown exactly as written, line breaks included, and are never
  treated as markup. `http://` and `https://` addresses become links that open in a new tab without
  telling the site where the visitor came from (`src/utils/linkify.js`); nothing else is linked.
- **Reading older messages** is not interrupted: the list follows the newest message only while you
  are at the bottom, and otherwise offers a "new messages" button. Sending brings you back down.
- Enter sends, Shift+Enter starts a new line, and a message can be up to 500 characters (the
  backend's limit, checked here first).

The state is a reducer (`src/features/chat/chatState.js`), `useChat` connects it to the room's
connection, and the components are in `src/components/chat/`. The chat lives and dies with the room:
the backend deletes it when the room closes.

## How signing in works

- Signing in (with an account or as a guest) returns a short-lived **access token**. It is kept in
  memory only (`src/stores/authStore.js`), never in `localStorage`, a cookie the page can read, or a URL.
- The backend also sets an **HttpOnly session cookie** that page scripts cannot read. When the app
  starts it calls `POST /api/auth/refresh`, which turns that cookie into a new access token. That is
  how a reload, or a second tab, stays signed in.
- The token is renewed a minute before it expires, and once more on demand if a request gets a 401.
- Tabs tell each other about signing in and out, so they never disagree about who is signed in.
- All of this lives in `src/features/authentication/session.js`. Components use the hooks in
  `src/features/authentication/hooks.js` and never touch tokens.

## Testing

- **Unit and component tests** (`src/**/*.test.js(x)`, about 630): pure logic (the sync engine,
  chat state, clock measurement, the players with a simulated browser) and whole pages mounted
  with the real routes and a fake connection. `npm run test:coverage` reports 96% of statements.
- **Browser tests** (`e2e/`, about 205 per browser) run the production build with the backend faked at
  the network level, including a small STOMP server. The browser's real player plays a real video.
  Every test also fails if the page throws an uncaught error or logs an unexpected one
  (`e2e/support/test.js`).
- **Audits** (`e2e/audit.spec.js`): every screen is opened at six sizes, from a 320 px phone to a
  1920 px monitor, and must not scroll sideways; and every screen, with its dialogs and error
  states, must pass axe's automated accessibility check (WCAG 2.1 A and AA).
- **Three engines.** Everything passes in Chromium. In Firefox the accessibility checks are skipped
  (the checker now and then crashes that test browser's tab; the pages themselves work there). In WebKit on
  Windows the tests that need the sample video to really play are skipped (that build has no
  decoder for it; Safari has), as are three that walk through links with Tab (Safari's Tab stops
  only at form fields unless a system setting is changed).
- **Against the real backend.** Each phase was also checked with two or more real browsers against
  the running Spring Boot server: sign-in, rooms, reconnecting, uploads, a real HLS stream and
  YouTube, how far apart two players are, and chat. Those scripts are not part of the repository;
  the checks they made are listed in the phase reports.
- **Real YouTube needs a browser that is not automated.** YouTube often refuses to stream from the
  middle of a video to a browser driven by Playwright or Selenium. It stalls, then reports error 5,
  even on a bare page without this app. The same steps in a normal browser window play every time.
  So check real YouTube by hand. The automated tests use a stand-in for YouTube's player.

What automated tests cannot tell you: how it feels on a real phone, real Safari on a Mac or iPhone,
and screen readers. Those are worth a manual pass before a public launch.

## Going to production

```bash
VITE_API_BASE_URL=https://api.example.com npm run build   # the address is compiled in
```

`dist/` is a static site. What its host must do:

- **Serve `index.html` for every path that is not a file** (`/rooms/ABC234` is a route of the app,
  not a file). Most static hosts call this a "single-page app fallback" or a rewrite to
  `/index.html`.
- **Cache `/assets/*` for a long time** (the file names change with their content) and **do not
  cache `index.html`**, so a new release is picked up on the next visit. On Vercel, `vercel.json`
  does both (and the fallback above): without it, Vercel makes browsers check every file again on
  every visit (16 extra requests, measured on the live site).
- `index.html` asks the browser to open its connections to the backend (`preconnect`) while the
  app's code is still downloading, so the first request does not also wait for the TLS handshake.
- **Use HTTPS.** The WebSocket address is derived from `VITE_API_BASE_URL`: `https` becomes `wss`.

What the backend needs for it (see its `application.properties`):

| Setting                    | In production                                                       |
| -------------------------- | ------------------------------------------------------------------- |
| `CORS_ALLOWED_ORIGINS`     | the frontend's address, e.g. `https://app.example.com`              |
| `SESSION_COOKIE_SECURE`    | `true`                                                              |
| `SESSION_COOKIE_SAME_SITE` | `Lax` when both are on the same site (`app.` and `api.example.com`) |
| `JWT_SECRET`               | set, so sessions survive a restart                                  |

**Hosts that put the backend to sleep.** Some hosts stop a backend nobody has used for a while and
start it again on the next request: Render's free plan does after 15 minutes, and starting takes a
minute or more, longer than the app's 15-second limit for an answer. The app copes: when it has not
heard from the backend for 10 minutes (remembered in `localStorage`, so a reload or another tab
needs no check), it first calls `GET /actuator/health` (again every 2 seconds
while nothing answers) and holds the real request until the backend answers, showing "Connecting to
the server…" if that takes more than a moment. Each request is still sent only once. After 3
minutes without an answer it gives up, and the usual "Can't reach the server" appears; for the
next minute requests then fail straight away instead of waiting again
(`src/services/api/serverWake.js`).

The easiest setup is the frontend and the backend on one site (two subdomains, or one domain with
`/api` and `/ws` proxied to the backend): the session cookie then works with `SameSite=Lax`. On two
unrelated sites it needs `SameSite=None`, which browsers that block third-party cookies refuse.

Worth adding at the host: `X-Content-Type-Options: nosniff`, `Referrer-Policy:
strict-origin-when-cross-origin`, and a Content-Security-Policy. The policy has to allow what the
app uses by design: connections to the backend (`connect-src`, including `wss:`), YouTube's script
and frame (`https://www.youtube.com`, `https://www.youtube-nocookie.com`), `blob:` media for HLS,
and video from wherever people paste links (`media-src` cannot be narrow).

## Known limits

Things the backend does not offer, so the app cannot:

- A single backend instance: its message broker and its record of open connections are in the
  server's memory, and uploads are on its disk.
- An uploaded video's address works for anyone who has it while the room is open.
- No typing indicator, message editing, "joined" lines in the chat, or a playback speed button.

The backend limits how often things can be done (sign-in attempts, rooms, uploads, chat messages,
playback commands; see section 5 of its `API.md`). When a limit is reached the app shows the
backend's own message, such as "Too many attempts. Try again in 42 seconds.": on the form, on the
chat message that was not sent, or under the player.

On the frontend's side: when one viewer's connection stalls, the others do not wait for them (they
catch up when their video resumes), and YouTube viewers can be up to about a second apart.

In music rooms: Spotify plays a 30-second preview to listeners not signed in to Spotify in that
browser, so in one room some may hear a preview and others the whole song (a preview listener who
may control the room moves it on when the preview ends), and Spotify seeks to whole seconds. In a
room only the host controls, only the host's player reports the end of a song. Lyrics are LRCLIB's,
crowd-sourced, not licensed: some songs have none, and a Spotify song (whose link gives no artist)
needs the listener to search for it with its artist.

## Where things live

| Folder                         | Contents                                                               |
| ------------------------------ | ---------------------------------------------------------------------- |
| `src/routes/`                  | `paths.js` (every URL), `routes.jsx` (the route table), `guards.jsx`,  |
|                                | `pages.js` and `lazyPage.jsx` (pages downloaded on demand)             |
| `src/pages/`                   | One component per page; `pages/home/` holds the home sections          |
| `src/features/authentication/` | Session handling, form rules, sign-in hooks                            |
| `src/features/rooms/`          | Room hooks (create, join, load, leave, live connection), form rules    |
| `src/components/room/`         | Pieces of the room pages: entry, participants, invite, synced player   |
| `src/components/experience/`   | The video and music artwork (CSS only) of the home page and entry      |
| `src/components/music/`        | The music room: now playing, controls, equalizer, queue, lyrics, tabs  |
| `src/features/music/`          | Music state, the player hook, the controls' controller, lyrics         |
| `src/services/music/`          | Where a track plays from, and its players (audio, YouTube, Spotify)    |
| `src/features/playback/`       | The room's video: choosing it, the player hook, keeping it in sync     |
| `src/features/chat/`           | The chat's state and the hook that connects it to the room             |
| `src/components/chat/`         | The chat panel: the conversation and the box to write in               |
| `src/services/video/`          | The players (file, HLS, YouTube) behind one contract                   |
| `src/components/video/`        | The player, its controls, and the form to choose a video               |
| `src/hooks/`, `src/utils/`     | Small reusable hooks and helpers                                       |
| `src/services/api/`            | The Axios client (with `serverWake.js`), one module per backend area   |
| `src/stores/`                  | Zustand stores: who is signed in, the open room's live state           |
| `src/services/websocket/`      | The room's live connection (STOMP over WebSocket), clock measurement   |
| `src/components/layout/`       | The frame around pages: header, account menu, footer                   |
| `src/components/common/`       | Small pieces shared by pages (logo, form fields, message page)         |
| `src/components/ui/`           | shadcn/ui components, as generated                                     |
| `src/constants/`               | Configuration read from the environment                                |
| `src/styles/`                  | Tailwind entry point and theme colors                                  |
| `src/test/`                    | Test setup and `renderApp`, which mounts the whole app in a test       |
| `e2e/`                         | Playwright tests; `e2e/fixtures/sample.webm` is a real 9-second video; |
|                                | `e2e/support/` has the fake backend and the shared test setup          |
