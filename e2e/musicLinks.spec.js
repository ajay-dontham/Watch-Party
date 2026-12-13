import { expect, needsAudioPlayback, test } from './support/test'
import {
  fakeBackend,
  SAMPLE_AUDIO_URL,
  someoneElsesRoom,
  SPOTIFY_ON_YOUTUBE,
} from './support/fakeBackend'

// Adding songs to a music room from links, in a real browser: YouTube Music and Spotify songs
// played in their providers' own players (imitations here, behaving as the real ones were
// measured to), JioSaavn explained instead of added, and what others add arriving live.

const gita = { userId: 'guest-1', displayName: 'Gita', guest: true }
const YOUTUBE_MUSIC_LINK = 'https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=shared'
const SPOTIFY_LINK = 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=abc'
const JIOSAAVN_LINK = 'https://www.jiosaavn.com/song/tum-hi-ho/EToxUyFpcwQ'

// Playwright's Firefox on Windows is slow here (see musicPlayer.spec.js)
const slowExpect = expect.configure({ timeout: 20_000 })
test.beforeEach(({ browserName }) => {
  test.slow(browserName === 'firefox', 'Playwright Firefox is slow on Windows')
})

async function openEmptyMusicRoom(page) {
  const backend = await fakeBackend(page, {
    signedInAs: gita,
    rooms: [someoneElsesRoom('ABC234', { type: 'MUSIC' })],
  })
  await page.goto('/music/ABC234')
  await slowExpect(page.getByText('Live', { exact: true })).toBeVisible()
  return backend
}

const stage = (page) => page.getByRole('region', { name: 'Now playing' })

async function addSong(page, link) {
  await page.getByRole('button', { name: 'Add song' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Add a song' })
  await dialog.getByLabel('Song link').fill(link)
  return dialog
}

test('a YouTube Music song is looked up, added, and plays in YouTube’s player', async ({
  page,
}) => {
  const backend = await openEmptyMusicRoom(page)

  const dialog = await addSong(page, YOUTUBE_MUSIC_LINK)
  await expect(dialog.getByText('Never Gonna Give You Up')).toBeVisible()
  await expect(dialog.getByText('Rick Astley')).toBeVisible()
  await expect(dialog.getByText('YouTube Music', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Add to queue' }).click()
  await expect(dialog).toBeHidden()

  expect(backend.musicLog).toEqual([`resolve ${YOUTUBE_MUSIC_LINK}`, `queue ${YOUTUBE_MUSIC_LINK}`])
  await expect(stage(page).getByRole('heading', { name: 'Never Gonna Give You Up' })).toBeVisible()
  const youtube = page.getByTestId('youtube-player')
  await expect(youtube).toHaveAttribute('data-video-id', 'dQw4w9WgXcQ')
  // Seen, and big enough (YouTube's rules: at least 200 by 200 pixels)
  const box = await youtube.boundingBox()
  expect(box.height).toBeGreaterThanOrEqual(200)
  expect(box.width).toBeGreaterThanOrEqual(200)

  await stage(page).getByRole('button', { name: 'Play' }).click()
  await expect(stage(page).getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect(youtube).toHaveAttribute('data-state', '1') // YT.PlayerState.PLAYING
})

test('a Spotify song found on YouTube is added from there, to play in full', async ({ page }) => {
  const backend = await openEmptyMusicRoom(page)

  const dialog = await addSong(page, SPOTIFY_ON_YOUTUBE)
  const matches = dialog.getByRole('group', { name: 'Play the whole song from YouTube?' })
  await expect(matches.getByRole('radio')).toHaveCount(2)
  await expect(matches.getByRole('radio', { name: /Official Video/ })).toBeChecked()
  await matches.getByRole('radio', { name: /Live at Wembley/ }).check()
  await dialog.getByRole('button', { name: 'Add the whole song from YouTube' }).click()
  await expect(dialog).toBeHidden()

  expect(backend.musicLog).toEqual([
    `resolve ${SPOTIFY_ON_YOUTUBE}`,
    'queue https://www.youtube.com/watch?v=XXYlFuWEuKI',
  ])
  await expect(page.getByTestId('youtube-player')).toHaveAttribute('data-video-id', 'XXYlFuWEuKI')
})

test('a Spotify song plays in Spotify’s player, which says about previews', async ({ page }) => {
  await openEmptyMusicRoom(page)

  const dialog = await addSong(page, SPOTIFY_LINK)
  await expect(dialog.getByText('Blinding Lights')).toBeVisible()
  await dialog.getByRole('button', { name: 'Add to queue' }).click()

  const embed = page.getByTestId('spotify-embed')
  await expect(embed).toHaveAttribute('data-uri', 'spotify:track:4cOdK2wGLETKBW3PvgPWqT')
  await expect(stage(page).getByText(/30-second preview for everyone else/)).toBeVisible()
  await expect(stage(page).getByRole('slider', { name: 'Volume' })).toBeDisabled()

  await stage(page).getByRole('button', { name: 'Play' }).click()
  await expect(stage(page).getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect(embed).toHaveAttribute('data-state', 'playing')
  // The song moves on (whatever second a slow browser happens to look at)
  const seek = stage(page).getByRole('slider', { name: 'Seek' })
  await slowExpect.poll(async () => Number(await seek.inputValue())).toBeGreaterThan(500)
  await expect(stage(page).getByText('0:29')).toBeVisible() // the preview's length, from Spotify

  await stage(page).getByRole('button', { name: 'Pause' }).click()
  await expect(embed).toHaveAttribute('data-state', 'paused')
})

test('a JioSaavn song is explained, with a way to open it there, and not added', async ({
  page,
}) => {
  const backend = await openEmptyMusicRoom(page)

  const dialog = await addSong(page, JIOSAAVN_LINK)

  await expect(dialog.getByText(/JioSaavn does not let other sites play its music/)).toBeVisible()
  const open = dialog.getByRole('link', { name: 'Open in JioSaavn' })
  await expect(open).toHaveAttribute('href', JIOSAAVN_LINK)
  await expect(open).toHaveAttribute('target', '_blank')
  await expect(dialog.getByRole('button', { name: 'Add to queue' })).toBeDisabled()
  expect(backend.musicLog).toEqual([`resolve ${JIOSAAVN_LINK}`])
  expect(backend.rooms.get('ABC234').music.queue).toHaveLength(0)
})

test('a link that is not a song says what the room can play', async ({ page }) => {
  await openEmptyMusicRoom(page)

  const dialog = await addSong(page, 'https://www.example.com/my-favourite-page')

  await expect(dialog.getByRole('alert')).toContainText(
    'That link is not a song this room can play',
  )
  await expect(dialog.getByRole('button', { name: 'Add to queue' })).toBeDisabled()
})

test('an audio file link plays in the audio element', async ({ page }) => {
  needsAudioPlayback(page)
  await openEmptyMusicRoom(page)

  const dialog = await addSong(page, SAMPLE_AUDIO_URL)
  await expect(dialog.getByText('sample', { exact: true })).toBeVisible()
  await expect(dialog.getByText('Audio link', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Add to queue' }).click()

  await expect(page.locator('[data-testid="music-player"] audio')).toHaveAttribute(
    'src',
    SAMPLE_AUDIO_URL,
  )
  await stage(page).getByRole('button', { name: 'Play' }).click()
  await slowExpect(stage(page).getByRole('button', { name: 'Pause' })).toBeVisible()
})

test('songs others add arrive for everyone in the room', async ({ page }) => {
  const backend = await openEmptyMusicRoom(page)

  backend.someoneAddsSong('ABC234', 'Meera', SPOTIFY_LINK)
  backend.someoneAddsSong('ABC234', 'Ravi', YOUTUBE_MUSIC_LINK)

  const songs = page.getByRole('list', { name: 'Songs in the queue' }).getByRole('listitem')
  await expect(songs).toHaveCount(2)
  await expect(songs.nth(0)).toContainText('added by Meera')
  await expect(songs.nth(1)).toContainText('added by Ravi')
  // The first song added became the room's song
  await expect(stage(page).getByRole('heading', { name: 'Blinding Lights' })).toBeVisible()
})

test('a listener in a room only the host controls cannot add songs', async ({ page }) => {
  await fakeBackend(page, {
    signedInAs: gita,
    rooms: [someoneElsesRoom('ABC234', { type: 'MUSIC', playbackControl: 'HOST_ONLY' })],
  })
  await page.goto('/music/ABC234')

  await slowExpect(
    page.getByText('The host adds the songs in this room. They show here.'),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add song' })).toHaveCount(0)
})
