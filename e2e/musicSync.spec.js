import { expect, needsAudioPlayback, test } from './support/test'
import { fakeBackend, SAMPLE_AUDIO_URL, serverNow, someoneElsesRoom } from './support/fakeBackend'

// A music room plays in step, in a real browser with a real file: what the listener does goes to
// the room, the player follows what others do (where the song is by now, by the server's clock),
// the end of a song moves the room on, and a dropped connection catches up.

const gita = { userId: 'guest-1', displayName: 'Gita', guest: true }
const ADDED_AT = '2026-12-09T10:00:00Z'
const CODE = 'ABC234'

// A real 10-second WAV stands in for the songs
const SONGS = [
  {
    id: 't1',
    title: 'Sample groove',
    durationMs: 10_000,
    source: { provider: 'DIRECT_URL', url: SAMPLE_AUDIO_URL },
    addedBy: 'host-ravi',
    addedByName: 'Ravi',
    addedAt: ADDED_AT,
  },
  {
    id: 't2',
    title: 'Second song',
    durationMs: 10_000,
    source: { provider: 'DIRECT_URL', url: `${SAMPLE_AUDIO_URL}?second` },
    addedBy: 'guest-1',
    addedByName: 'Gita',
    addedAt: ADDED_AT,
  },
]

// Playwright's Firefox on Windows is slow (see musicPlayer.spec.js)
const slowExpect = expect.configure({ timeout: 20_000 })
test.beforeEach(({ browserName }) => {
  test.slow(browserName === 'firefox', 'Playwright Firefox is slow on Windows')
})

/** `playing`: { at, ago } to start with the first song already playing from `at` seconds. */
function musicRoom({ playing, ...options } = {}) {
  return someoneElsesRoom(CODE, {
    type: 'MUSIC',
    music: {
      queue: SONGS,
      currentTrackId: 't1',
      playing: Boolean(playing),
      positionMs: playing ? playing.at * 1000 : 0,
      playbackRate: 1,
      updatedAt: serverNow() - (playing?.ago ?? 0),
      updatedBy: 'host-ravi',
      playbackVersion: 1,
      queueVersion: 2,
    },
    ...options,
  })
}

async function openRoom(page, room = musicRoom()) {
  needsAudioPlayback(page)
  const backend = await fakeBackend(page, { signedInAs: gita, rooms: [room] })
  await page.goto(`/music/${CODE}`)
  await slowExpect(page.getByText('Live', { exact: true })).toBeVisible()
  return backend
}

const stage = (page) => page.getByRole('region', { name: 'Now playing' })
const audio = (page) => page.locator('[data-testid="music-player"] audio')
const position = (page) => audio(page).evaluate((element) => element.currentTime)
const isPlaying = (page) => audio(page).evaluate((element) => !element.paused && !element.ended)
/** How far the page's player is from where the room's song should be, in seconds. */
const distance = async (page, backend) =>
  Math.abs((await position(page)) - backend.expectedMusicPosition(CODE))

test('play and pause are done for the whole room', async ({ page }) => {
  const backend = await openRoom(page)
  await slowExpect(stage(page).getByRole('button', { name: 'Play' })).toBeEnabled()

  await stage(page).getByRole('button', { name: 'Play' }).click()

  await slowExpect(stage(page).getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect
    .poll(() => backend.musicCommands)
    .toEqual([
      {
        kind: 'playback',
        trackId: 't1',
        playing: true,
        positionMs: 0,
        version: 1,
        userId: gita.userId,
      },
    ])
  expect(backend.rooms.get(CODE).music).toMatchObject({ playing: true, playbackVersion: 2 })
  await expect(
    stage(page).getByText('Playing for everyone in the room · last change by you'),
  ).toBeVisible()

  await stage(page).getByRole('button', { name: 'Pause' }).click()
  await expect.poll(() => backend.rooms.get(CODE).music.playing).toBe(false)
  expect(backend.musicCommands.at(-1)).toMatchObject({
    kind: 'playback',
    playing: false,
    version: 2,
  })
  await expect.poll(() => isPlaying(page)).toBe(false)
})

test('the player follows what someone else does', async ({ page }) => {
  const backend = await openRoom(page)
  await slowExpect(stage(page).getByRole('button', { name: 'Play' })).toBeEnabled()

  backend.someoneControlsMusic(CODE, 'playback', { trackId: 't1', playing: true, at: 3 })

  await slowExpect.poll(() => isPlaying(page)).toBe(true)
  await slowExpect.poll(() => distance(page, backend)).toBeLessThan(0.3)
  await expect(stage(page).getByText(/last change by Ravi/)).toBeVisible()

  backend.someoneControlsMusic(CODE, 'playback', { trackId: 't1', playing: false, at: 6.5 })

  await expect.poll(() => isPlaying(page)).toBe(false)
  await expect.poll(() => position(page)).toBeCloseTo(6.5, 1)
  expect(backend.musicCommands).toEqual([]) // following is not acting
})

test('a song under way is joined where the room is by now', async ({ page }) => {
  // Playing from 0:02, for a second and a half already
  const backend = await openRoom(page, musicRoom({ playing: { at: 2, ago: 1_500 } }))

  await slowExpect.poll(() => isPlaying(page)).toBe(true)
  await slowExpect.poll(() => distance(page, backend)).toBeLessThan(0.3)
  // Joining is not playing, pausing or seeking (a slow browser may see the song end, and say so)
  expect(backend.musicCommands.filter(({ kind }) => kind !== 'ended')).toEqual([])
})

test('the end of a song moves the room on to the next one', async ({ page }) => {
  // Two seconds before the end of the first song
  const backend = await openRoom(page, musicRoom({ playing: { at: 8, ago: 0 } }))

  await slowExpect(stage(page).getByRole('heading', { name: 'Second song' })).toBeVisible()
  expect(backend.musicCommands).toContainEqual(
    expect.objectContaining({ kind: 'ended', trackId: 't1', userId: gita.userId }),
  )
  expect(backend.rooms.get(CODE).music).toMatchObject({ currentTrackId: 't2', playing: true })
  await expect(audio(page)).toHaveAttribute('src', `${SAMPLE_AUDIO_URL}?second`)
  await slowExpect.poll(() => isPlaying(page)).toBe(true)
})

test('next asks the room, and the song changes when the room says so', async ({ page }) => {
  const backend = await openRoom(page)

  await stage(page).getByRole('button', { name: 'Next song' }).click()

  await slowExpect(stage(page).getByRole('heading', { name: 'Second song' })).toBeVisible()
  expect(backend.musicCommands).toEqual([
    { kind: 'track', trackId: 't2', version: 1, userId: gita.userId },
  ])
  // The room was paused: so is the next song
  expect(backend.rooms.get(CODE).music).toMatchObject({ currentTrackId: 't2', playing: false })
})

test('a refused change says why, and nothing changes', async ({ page }) => {
  const backend = await openRoom(page)
  backend.refuseCommands('Someone else changed the music at the same moment.')

  await stage(page).getByRole('button', { name: 'Next song' }).click()

  await expect(
    stage(page).getByRole('alert').filter({ hasText: 'Someone else changed the music' }),
  ).toBeVisible()
  await expect(stage(page).getByRole('heading', { name: 'Sample groove' })).toBeVisible()
})

test('after a dropped connection the page catches up with the room', async ({ page }) => {
  const backend = await openRoom(page)
  await slowExpect(stage(page).getByRole('button', { name: 'Play' })).toBeEnabled()

  backend.dropConnections(CODE)
  // While the page is away, the room moves on to the next song and plays it
  backend.someoneControlsMusic(CODE, 'track', { trackId: 't2', playing: true })

  await slowExpect(stage(page).getByRole('heading', { name: 'Second song' })).toBeVisible()
  await slowExpect.poll(() => isPlaying(page)).toBe(true)
  await slowExpect.poll(() => distance(page, backend)).toBeLessThan(0.3)
})
