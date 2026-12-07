import { readFileSync } from 'node:fs'
import { expect, needsVideoPlayback, test } from './support/test'
import {
  fakeBackend,
  MISSING_VIDEO_URL,
  SAMPLE_VIDEO_FILE,
  SAMPLE_VIDEO_URL,
  someoneElsesRoom,
  YOUTUBE_BLOCKED_URL,
  YOUTUBE_URL,
} from './support/fakeBackend'

// The room's video: choosing it (link or upload) and playing it. The browser's real player plays
// a real (tiny) video file; YouTube's player is an imitation, so nothing here needs the internet.

const gita = { userId: 'guest-1', displayName: 'Gita', guest: true }

const player = (page) => page.getByRole('region', { name: /^Video player/ })
const video = (page) => player(page).locator('video')
const control = (page, name) => player(page).getByRole('button', { name, exact: true })
const slider = (page, name) => player(page).getByRole('slider', { name })
const position = (page) => video(page).evaluate((element) => element.currentTime)

/**
 * A video file over the size that goes up in chunks (8 MB): the sample, padded to 9 MB, which
 * the fake backend takes as three chunks of 4, 4 and 1 MB.
 */
function largeVideo(name = 'holiday.webm') {
  const sample = readFileSync(SAMPLE_VIDEO_FILE)
  const buffer = Buffer.alloc(9 * 1024 * 1024)
  sample.copy(buffer)
  return { name, mimeType: 'video/webm', buffer }
}

/** Opens a room hosted by Ravi as Gita. `room` are options for someoneElsesRoom. */
async function enterRoom(page, room = {}) {
  const backend = await fakeBackend(page, {
    signedInAs: gita,
    rooms: [someoneElsesRoom('ABC234', room)],
  })
  await page.goto('/rooms/ABC234')
  await expect(page.getByText('Live', { exact: true })).toBeVisible()
  return backend
}

/** Opens a room that is already watching the sample video, once the video can be played. */
async function enterRoomWithVideo(page, room = {}) {
  needsVideoPlayback(page)
  const backend = await enterRoom(page, {
    video: SAMPLE_VIDEO_URL,
    videoTitle: 'Sample clip',
    ...room,
  })
  await expect(control(page, 'Play')).toBeEnabled()
  return backend
}

test.describe('choosing a video', () => {
  test('a pasted link becomes the video of the room', async ({ page }) => {
    needsVideoPlayback(page)
    const backend = await enterRoom(page)
    await expect(page.getByRole('heading', { name: 'Choose something to watch' })).toBeVisible()

    await page.getByLabel('Video link').fill(SAMPLE_VIDEO_URL)
    await page.getByLabel('Title (optional)').fill('Sample clip')
    await page.getByRole('button', { name: 'Watch this' }).click()

    await expect(page.getByRole('region', { name: 'Video player: Sample clip' })).toBeVisible()
    await expect(control(page, 'Play')).toBeEnabled()
    await expect(player(page)).toContainText('0:00 / 0:09')
    expect(backend.rooms.get('ABC234').playback.source).toEqual({
      type: 'DIRECT_URL',
      url: SAMPLE_VIDEO_URL,
      title: 'Sample clip',
    })
    // The browser plays the original file from where it is, at its own resolution
    await expect
      .poll(() => video(page).evaluate((element) => element.currentSrc))
      .toBe(SAMPLE_VIDEO_URL)
    await expect.poll(() => video(page).evaluate((element) => element.videoWidth)).toBe(320)
    await expect.poll(() => video(page).evaluate((element) => element.videoHeight)).toBe(180)
  })

  test('a link that is not one is refused before anything is sent', async ({ page }) => {
    const backend = await enterRoom(page)

    await page.getByLabel('Video link').fill('videos.example/sample.webm')
    await page.getByRole('button', { name: 'Watch this' }).click()

    await expect(page.getByText('Enter a link that starts with http:// or https://')).toBeVisible()
    expect(backend.requests.filter((request) => request.startsWith('PUT'))).toHaveLength(0)
  })

  test("the backend's reason is shown when it refuses a link", async ({ page }) => {
    await enterRoom(page)

    await page.getByLabel('Video link').fill('https://www.youtube.com/feed/trending')
    await page.getByRole('button', { name: 'Watch this' }).click()

    await expect(page.getByRole('alert')).toHaveText('That YouTube link does not point to a video')
    await expect(page.getByLabel('Video link')).toBeVisible() // still here, to fix the link
  })

  test('an uploaded file becomes the video of the room', async ({ page }) => {
    needsVideoPlayback(page)
    const backend = await enterRoom(page)

    await page.getByRole('button', { name: 'Upload a file' }).click()
    await page.getByLabel('Video file').setInputFiles(SAMPLE_VIDEO_FILE)
    await expect(page.getByText('sample.webm')).toBeVisible()
    await page.getByRole('button', { name: 'Upload and watch' }).click()

    await expect(page.getByRole('region', { name: 'Video player: sample' })).toBeVisible()
    await expect(control(page, 'Play')).toBeEnabled()
    // One upload, played from the backend's address for this room
    expect(backend.uploads).toHaveLength(1)
    expect(backend.uploads[0].filename).toBe('sample.webm')
    await expect
      .poll(() => video(page).evaluate((element) => element.currentSrc))
      .toBe(`http://localhost:8080/api/rooms/ABC234/video/file/${backend.uploads[0].id}`)
    await expect.poll(() => video(page).evaluate((element) => element.videoWidth)).toBe(320)

    await control(page, 'Play').click()
    await expect.poll(() => position(page)).toBeGreaterThan(0.3)
  })

  test('a large file goes up in chunks and becomes the video of the room', async ({ page }) => {
    needsVideoPlayback(page)
    const backend = await enterRoom(page)

    await page.getByRole('button', { name: 'Upload a file' }).click()
    await page.getByLabel('Video file').setInputFiles(largeVideo())
    await page.getByRole('button', { name: 'Upload and watch' }).click()

    await expect(page.getByRole('region', { name: 'Video player: holiday' })).toBeVisible()
    await expect(control(page, 'Play')).toBeEnabled()
    expect(backend.chunkedUploads.filter((step) => step === 'init')).toHaveLength(1)
    // Every chunk arrived (one may have been sent again: a retry is allowed)
    expect(new Set(backend.chunkedUploads.filter((step) => step.startsWith('chunk')))).toEqual(
      new Set(['chunk 0', 'chunk 1', 'chunk 2']),
    )
    expect(backend.uploads).toHaveLength(1)
  })

  test('a chunked upload can be cancelled, and the server is told', async ({ page }) => {
    const backend = await enterRoom(page)
    backend.uploadsSlowly(5_000)

    await page.getByRole('button', { name: 'Upload a file' }).click()
    await page.getByLabel('Video file').setInputFiles(largeVideo())
    await page.getByRole('button', { name: 'Upload and watch' }).click()
    await expect(page.getByRole('progressbar', { name: 'Upload progress' })).toBeVisible()
    await expect.poll(() => backend.chunkedUploads).toContain('chunk 0')

    await page.getByRole('button', { name: 'Cancel' }).click()

    await expect.poll(() => backend.chunkedUploads).toContain('cancel')
    await expect(page.getByRole('progressbar')).toBeHidden()
    await expect(page.getByRole('alert')).toBeHidden() // cancelling is not an error
    expect(backend.uploads).toHaveLength(0)
  })

  test('a file that is not a video is refused before uploading', async ({ page }) => {
    const backend = await enterRoom(page)

    await page.getByRole('button', { name: 'Upload a file' }).click()
    await page.getByLabel('Video file').setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not a video'),
    })

    await expect(page.getByRole('alert')).toContainText('Choose a video file: MP4, M4V, MOV')
    await page.getByRole('button', { name: 'Upload and watch' }).click()
    expect(backend.requests.filter((request) => request.includes('/upload'))).toHaveLength(0)
  })

  test('the video can be changed for another one', async ({ page }) => {
    await enterRoomWithVideo(page)

    await page.getByRole('button', { name: 'Change video' }).click()
    const dialog = page.getByRole('dialog', { name: 'Change the video' })
    await dialog.getByLabel('Video link').fill(YOUTUBE_URL)
    await dialog.getByRole('button', { name: 'Watch this' }).click()

    await expect(dialog).toBeHidden()
    await expect(page.getByTestId('youtube-player')).toBeVisible()
    await expect(video(page)).toHaveCount(0) // the old player is gone
  })
})

test.describe('who may choose', () => {
  test('a guest waits when only the host controls the video, and gets what the host picks', async ({
    page,
  }) => {
    needsVideoPlayback(page)
    const backend = await enterRoom(page, { playbackControl: 'HOST_ONLY' })

    await expect(
      page.getByRole('heading', { name: 'Waiting for the host to choose a video' }),
    ).toBeVisible()
    await expect(page.getByLabel('Video link')).toHaveCount(0)

    backend.someoneSetsVideo('ABC234', SAMPLE_VIDEO_URL, 'Sample clip')

    await expect(page.getByRole('region', { name: 'Video player: Sample clip' })).toBeVisible()
    await expect(player(page)).toContainText('0:00 / 0:09') // loaded
    await expect(control(page, 'Play')).toBeDisabled() // playing it is up to the host too
    await expect(page.getByRole('button', { name: 'Change video' })).toHaveCount(0)
  })

  test('someone who joins later gets the video the room is watching', async ({ page }) => {
    await enterRoomWithVideo(page)

    await expect(page.getByRole('region', { name: 'Video player: Sample clip' })).toBeVisible()
    await expect(player(page)).toContainText('0:00 / 0:09')
  })

  test("everyone's player swaps when someone else changes the video", async ({ page }) => {
    const backend = await enterRoomWithVideo(page)
    await control(page, 'Play').click()
    await expect(control(page, 'Pause')).toBeVisible()

    backend.someoneSetsVideo('ABC234', YOUTUBE_URL, 'Big Buck Bunny')

    await expect(page.getByRole('region', { name: 'Video player: Big Buck Bunny' })).toBeVisible()
    await expect(page.getByTestId('youtube-player')).toBeVisible()
    await expect(video(page)).toHaveCount(0)
    await expect(control(page, 'Play')).toBeEnabled() // a new video starts paused
  })
})

test.describe('playing a video', () => {
  test('plays and pauses', async ({ page }) => {
    await enterRoomWithVideo(page)

    await control(page, 'Play').click()
    await expect(control(page, 'Pause')).toBeVisible()
    await expect.poll(() => position(page)).toBeGreaterThan(0.5)
    await expect(player(page)).not.toContainText('0:00 / 0:09')

    await control(page, 'Pause').click()
    await expect(control(page, 'Play')).toBeVisible()
    await expect.poll(() => video(page).evaluate((element) => element.paused)).toBe(true)
    const stoppedAt = await position(page)
    await page.waitForTimeout(400)
    expect(await position(page)).toBe(stoppedAt)
  })

  test('clicking the picture plays and pauses too', async ({ page }) => {
    await enterRoomWithVideo(page)

    await video(page).click({ force: true }) // the click lands on the layer over the picture
    await expect(control(page, 'Pause')).toBeVisible()

    await video(page).click({ force: true })
    await expect(control(page, 'Play')).toBeVisible()
  })

  test('seeks with the bar', async ({ page }) => {
    await enterRoomWithVideo(page)

    await slider(page, 'Seek').fill('6000') // milliseconds

    await expect.poll(() => position(page)).toBeCloseTo(6, 0)
    await expect(player(page)).toContainText('0:06 / 0:09')
    await expect(slider(page, 'Seek')).toHaveAttribute('aria-valuetext', '6 seconds of 9 seconds')

    // and keeps playing from there
    await control(page, 'Play').click()
    await expect.poll(() => position(page)).toBeGreaterThan(6.3)
  })

  test('a seek while playing stays where it was put', async ({ page }) => {
    await enterRoomWithVideo(page)
    await control(page, 'Play').click()
    await expect.poll(() => position(page)).toBeGreaterThan(0.4) // a position between steps

    await slider(page, 'Seek').fill('5000')

    // It must not jump back to where it was playing before the seek
    await expect.poll(() => position(page)).toBeGreaterThan(5.3)
    expect(await position(page)).toBeLessThan(8)
    await expect(control(page, 'Pause')).toBeVisible()
  })

  test('offers to play again at the end', async ({ page }) => {
    await enterRoomWithVideo(page)
    await slider(page, 'Seek').fill('8600')

    await control(page, 'Play').click()

    await expect(control(page, 'Play again')).toBeVisible()
    await control(page, 'Play again').click()
    await expect(control(page, 'Pause')).toBeVisible()
    await expect.poll(() => position(page)).toBeLessThan(3)
  })

  test('changes the volume and mutes', async ({ page }) => {
    await enterRoomWithVideo(page)

    await slider(page, 'Volume').fill('30')
    await expect.poll(() => video(page).evaluate((element) => element.volume)).toBe(0.3)

    await control(page, 'Mute').click()
    await expect.poll(() => video(page).evaluate((element) => element.muted)).toBe(true)
    await expect(slider(page, 'Volume')).toHaveValue('0')

    await control(page, 'Unmute').click()
    await expect.poll(() => video(page).evaluate((element) => element.muted)).toBe(false)
    await expect(slider(page, 'Volume')).toHaveValue('30')
  })

  test('goes full screen and back', async ({ page }) => {
    await enterRoomWithVideo(page)

    await control(page, 'Full screen').click()
    await expect(control(page, 'Exit full screen')).toBeVisible()
    expect(
      await player(page).evaluate((element) =>
        Boolean(document.fullscreenElement?.contains(element)),
      ),
    ).toBe(true)
    await expect(control(page, 'Pause').or(control(page, 'Play'))).toBeVisible() // controls come along

    await control(page, 'Exit full screen').click()
    await expect(control(page, 'Full screen')).toBeVisible()
  })

  test('stays full screen when someone changes the video', async ({ page }) => {
    const backend = await enterRoomWithVideo(page)
    await control(page, 'Full screen').click()
    await expect(control(page, 'Exit full screen')).toBeVisible()

    backend.someoneSetsVideo('ABC234', 'https://videos.example/sample.webm?second', 'Second clip')

    await expect(page.getByRole('region', { name: 'Video player: Second clip' })).toBeVisible()
    await expect(control(page, 'Exit full screen')).toBeVisible()
    expect(await page.evaluate(() => document.fullscreenElement !== null)).toBe(true)
  })

  test('works from the keyboard', async ({ page }) => {
    await enterRoomWithVideo(page)
    await control(page, 'Play').focus()

    await page.keyboard.press('k')
    await expect(control(page, 'Pause')).toBeVisible()
    await page.keyboard.press('k')
    await expect(control(page, 'Play')).toBeVisible()

    await page.keyboard.press('ArrowRight')
    await expect.poll(() => position(page)).toBeGreaterThan(4.5)

    await page.keyboard.press('m')
    await expect.poll(() => video(page).evaluate((element) => element.muted)).toBe(true)
  })

  test('explains a link that cannot be played, and lets it be replaced', async ({ page }) => {
    needsVideoPlayback(page)
    await enterRoom(page, { video: MISSING_VIDEO_URL })

    await expect(player(page).getByRole('alert')).toContainText("This video can't be played here.")
    await expect(control(page, 'Play')).toBeDisabled()

    await page.getByRole('button', { name: 'Change video' }).click()
    await page.getByRole('dialog').getByLabel('Video link').fill(SAMPLE_VIDEO_URL)
    await page.getByRole('dialog').getByRole('button', { name: 'Watch this' }).click()

    await expect(control(page, 'Play')).toBeEnabled()
    await expect(player(page).getByRole('alert')).toHaveCount(0)
  })
})

test.describe('YouTube', () => {
  test("plays in YouTube's own player, with this app's controls below it", async ({ page }) => {
    await enterRoom(page)
    await page.getByLabel('Video link').fill(YOUTUBE_URL)
    await page.getByRole('button', { name: 'Watch this' }).click()

    const youtube = page.getByTestId('youtube-player')
    await expect(youtube).toBeVisible()
    await expect(youtube).toHaveAttribute('data-video-id', 'aqz-KE-bpKQ')
    await expect(youtube).toHaveAttribute('data-host', 'https://www.youtube-nocookie.com')
    await expect(youtube).toHaveAttribute('data-controls', '0')
    await expect(player(page)).toContainText('0:00 / 3:32')

    await control(page, 'Play').click()
    await expect(control(page, 'Pause')).toBeVisible()
    await expect(player(page)).toContainText('0:01 / 3:32')

    await slider(page, 'Seek').fill('100000')
    await expect(player(page)).toContainText(/1:4\d \/ 3:32/)

    // Nothing of this app is drawn over YouTube's player
    const [frame, controls] = await Promise.all([
      youtube.boundingBox(),
      control(page, 'Pause').boundingBox(),
    ])
    expect(controls.y).toBeGreaterThanOrEqual(frame.y + frame.height)
    await expect(youtube.locator('xpath=..').locator('xpath=..').locator(':scope > *')).toHaveCount(
      1,
    )
  })

  test('says so when the owner does not allow the video on other sites', async ({ page }) => {
    await enterRoom(page, { video: YOUTUBE_BLOCKED_URL })

    await expect(player(page).getByRole('alert')).toHaveText(
      'The owner of this YouTube video does not allow it to be played on other sites.',
    )
    await expect(control(page, 'Play')).toBeDisabled()
  })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the player fits the screen and its controls can be reached', async ({ page }) => {
    await enterRoomWithVideo(page)

    const box = await player(page).boundingBox()
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(390)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)

    await expect(slider(page, 'Seek')).toBeVisible()
    await expect(slider(page, 'Volume')).toBeHidden() // phones use their volume buttons
    await control(page, 'Play').click()
    await expect(control(page, 'Pause')).toBeVisible()
    await control(page, 'Mute').click()
    await expect.poll(() => video(page).evaluate((element) => element.muted)).toBe(true)
  })

  test('choosing a video fits the screen', async ({ page }) => {
    await enterRoom(page)

    await expect(page.getByLabel('Video link')).toBeVisible()
    await page.getByRole('button', { name: 'Upload a file' }).click()
    await expect(page.getByLabel('Video file')).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
  })
})
