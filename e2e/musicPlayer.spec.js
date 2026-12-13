import { expect, needsAudioPlayback, test } from './support/test'
import { fakeBackend, SAMPLE_AUDIO_URL, someoneElsesRoom } from './support/fakeBackend'

// The music room's player in a real browser: a real file playing through an <audio> element,
// controls, panels that never disturb the player, and the listener's own volume.

const gita = { userId: 'guest-1', displayName: 'Gita', guest: true }
const ADDED_AT = '2026-12-08T10:00:00Z'

// A real 10-second WAV stands in for the songs
const SONGS = [
  {
    id: 't1',
    title: 'Sample groove',
    artist: 'The Testers',
    durationMs: 10_000,
    source: { provider: 'DIRECT_URL', url: SAMPLE_AUDIO_URL },
    addedBy: 'host-ravi',
    addedByName: 'Ravi',
    addedAt: ADDED_AT,
  },
  {
    id: 't2',
    title: 'Second song',
    source: { provider: 'DIRECT_URL', url: `${SAMPLE_AUDIO_URL}?second` },
    addedBy: 'guest-1',
    addedByName: 'Gita',
    addedAt: ADDED_AT,
  },
]

/**
 * Playwright's Firefox on Windows was measured taking up to 8 seconds, now and then more, for
 * what Chromium does in one (each of the page's requests passes through the test's network
 * handlers): waits that depend on the page loading get longer.
 */
const slowExpect = expect.configure({ timeout: 20_000 })
// ...and so do the tests as a whole there (from a hook: the file-level form of test.slow() was
// measured not to change the time limit)
test.beforeEach(({ browserName }) => {
  test.slow(browserName === 'firefox', 'Playwright Firefox is slow on Windows')
})

const musicRoom = ({ songs = SONGS, ...options } = {}) =>
  someoneElsesRoom('ABC234', {
    type: 'MUSIC',
    music: {
      queue: songs,
      currentTrackId: 't1',
      playing: false,
      positionMs: 0,
      playbackRate: 1,
      playbackVersion: 1,
      queueVersion: 2,
    },
    ...options,
  })

/** `prepare(backend)`: set up before the page opens (the lyrics: they are the panel shown first). */
async function openRoom(page, room = musicRoom(), prepare = () => {}) {
  const backend = await fakeBackend(page, { signedInAs: gita, rooms: [room] })
  prepare(backend)
  await page.goto('/music/ABC234')
  await slowExpect(page.getByText('Live', { exact: true })).toBeVisible()
  return backend
}

const stage = (page) => page.getByRole('region', { name: 'Now playing' })
const audio = (page) => page.locator('[data-testid="music-player"] audio')

test('a song plays, and the player is never replaced by switching panels or chatting', async ({
  page,
}) => {
  needsAudioPlayback(page)
  // One song: a slow browser may take longer than its ten seconds, and the next song would
  // rightly get a player of its own
  const backend = await openRoom(page, musicRoom({ songs: SONGS.slice(0, 1) }), (fake) =>
    // A line every second
    fake.setLyrics('Sample groove', {
      status: 'SYNCED',
      lines: Array.from({ length: 10 }, (_, second) => ({
        timeMs: second * 1000,
        text: `Line ${second + 1}`,
      })),
      source: 'LRCLIB',
    }),
  )
  await expect(stage(page).getByRole('heading', { name: 'Sample groove' })).toBeVisible()
  // Mark the element, to tell later whether it is still the same one
  await audio(page).evaluate((element) => {
    element.dataset.mark = 'first'
  })

  await stage(page).getByRole('button', { name: 'Play' }).click()
  await slowExpect(stage(page).getByRole('button', { name: 'Pause' })).toBeVisible()
  // The song moves on (whatever second a slow browser happens to look at)
  await slowExpect
    .poll(() => audio(page).evaluate((element) => element.currentTime))
    .toBeGreaterThan(0.5)
  const before = await audio(page).evaluate((element) => element.currentTime)

  const panels = page.getByRole('tablist', { name: 'Lyrics, chat and people' })
  await panels.getByRole('tab', { name: /lyrics/i }).click()
  // The line lit is the one being sung where the song is (line n starts at n - 1 seconds),
  // whatever second a slow browser happens to look at
  await slowExpect(page.locator('[aria-label="Lyrics"] [aria-current="true"]')).toHaveText(
    /^Line \d+$/,
  )
  await slowExpect
    .poll(() =>
      page.evaluate(() => {
        const time = document.querySelector('[data-testid="music-player"] audio').currentTime
        const lit = document.querySelector('[aria-label="Lyrics"] [aria-current="true"]')
        return Math.abs(Number(lit.textContent.replace('Line ', '')) - (Math.floor(time) + 1))
      }),
    )
    .toBeLessThanOrEqual(1)
  await expect(page.getByText('Lyrics from LRCLIB')).toBeVisible()
  // The song knows its length (10 s): not sent
  expect(backend.lyricsLookups).toEqual([
    { trackId: 't1', durationMs: null, title: null, artist: null },
  ])
  await panels.getByRole('tab', { name: /people/i }).click()
  await expect(page.getByText('2 of 4')).toBeVisible()
  await panels.getByRole('tab', { name: /chat/i }).click()
  await page.getByRole('textbox', { name: 'Message' }).fill('love this one')
  await page.getByRole('textbox', { name: 'Message' }).press('Enter')
  await expect(page.getByText('love this one')).toBeVisible()
  await panels.getByRole('tab', { name: /lyrics/i }).click()

  // The same element, and the song went on (playing still, or played to its end): never
  // reloaded, paused or restarted by any of that
  const after = await audio(page).evaluate((element) => ({
    mark: element.dataset.mark,
    currentTime: element.currentTime,
    ended: element.ended,
    stillGoing: !element.paused || element.ended,
  }))
  expect(after.mark).toBe('first')
  expect(after.stillGoing).toBe(true)
  // Further on, or at the end (where a slow browser may already have been the first time it looked)
  expect(after.ended || after.currentTime > before).toBe(true)
})

test('next, previous and the queue change the song', async ({ page }) => {
  needsAudioPlayback(page)
  await openRoom(page)

  await stage(page).getByRole('button', { name: 'Next song' }).click()
  await expect(stage(page).getByRole('heading', { name: 'Second song' })).toBeVisible()
  await expect(audio(page)).toHaveAttribute('src', `${SAMPLE_AUDIO_URL}?second`)
  await expect(stage(page).getByRole('button', { name: 'Next song' })).toBeDisabled()

  await page.getByRole('button', { name: 'Play Sample groove' }).click()
  await expect(stage(page).getByRole('heading', { name: 'Sample groove' })).toBeVisible()
  // A song picked from the queue starts playing
  await slowExpect(stage(page).getByRole('button', { name: 'Pause' })).toBeVisible()
})

test('seeking moves the song', async ({ page }) => {
  needsAudioPlayback(page)
  await openRoom(page)
  const seek = stage(page).getByRole('slider', { name: 'Seek' })
  await slowExpect(seek).toBeEnabled()

  await seek.focus()
  await page.keyboard.press('ArrowRight') // five seconds on

  await expect(stage(page).getByText('0:05')).toBeVisible()
  expect(await audio(page).evaluate((element) => Math.round(element.currentTime))).toBe(5)
})

test("the volume is the listener's own, and kept for the next visit", async ({ page }) => {
  await openRoom(page)
  const volume = stage(page).getByRole('slider', { name: 'Volume' })

  await volume.fill('30')
  expect(await audio(page).evaluate((element) => element.volume)).toBeCloseTo(0.3)

  await page.reload()
  await slowExpect(stage(page).getByRole('heading', { name: 'Sample groove' })).toBeVisible()
  await expect(volume).toHaveValue('30')
  expect(await audio(page).evaluate((element) => element.volume)).toBeCloseTo(0.3)
})

test('a listener in a room only the host controls can set the volume but not play', async ({
  page,
}) => {
  await fakeBackend(page, {
    signedInAs: gita,
    rooms: [musicRoom({ playbackControl: 'HOST_ONLY' })],
  })
  await page.goto('/music/ABC234')

  await slowExpect(
    stage(page).getByText('Only the host controls the music. The volume is yours.'),
  ).toBeVisible()
  // There is a next song, so these are off because of the room's rule, not for want of songs
  await expect(stage(page).getByRole('button', { name: 'Next song' })).toBeDisabled()
  await expect(stage(page).getByRole('button', { name: 'Previous song' })).toBeDisabled()
  await expect(stage(page).getByRole('button', { name: 'Play' })).toBeDisabled()
  await expect(stage(page).getByRole('slider', { name: 'Volume' })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Play Second song' })).toHaveCount(0)
})

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('the record and the equalizer stand still while the music plays', async ({ page }) => {
    needsAudioPlayback(page)
    await openRoom(page)
    await stage(page).getByRole('button', { name: 'Play' }).click()
    await expect(stage(page).getByRole('button', { name: 'Pause' })).toBeVisible()

    // Whatever is still moving, named, so a failure says what it is
    const moving = await stage(page).evaluate((element) =>
      element
        .getAnimations({ subtree: true })
        .filter((animation) => animation.playState === 'running')
        .map(
          (animation) =>
            `${animation.animationName ?? animation.transitionProperty} on <${animation.effect?.target?.tagName?.toLowerCase()} class="${String(animation.effect?.target?.className?.baseVal ?? animation.effect?.target?.className).slice(0, 80)}">`,
        ),
    )
    expect(moving).toEqual([])
  })
})
