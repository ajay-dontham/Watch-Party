import { expect, needsVideoPlayback, test } from './support/test'
import { fakeBackend, SAMPLE_VIDEO_URL, someoneElsesRoom, YOUTUBE_URL } from './support/fakeBackend'

// Synchronized playback, with the browser's real player and a real (9 second) video. The fake
// backend plays the server and everyone else in the room, and its clock runs 95 seconds ahead
// of the browser's: positions only match if the page measures that difference and allows for it.

const gita = { userId: 'guest-1', displayName: 'Gita', guest: true }
const CODE = 'ABC234'

const player = (page) => page.getByRole('region', { name: /^Video player/ })
const video = (page) => player(page).locator('video')
const control = (page, name) => player(page).getByRole('button', { name, exact: true })
const seekBar = (page) => player(page).getByRole('slider', { name: 'Seek' })
const position = (page) => video(page).evaluate((element) => element.currentTime)

/** How far (seconds) this page's video is from where the server says the room is. */
const distance = async (page, backend) =>
  Math.abs((await position(page)) - backend.expectedPosition(CODE))

/** Opens Ravi's room as Gita, with the sample video chosen. `room`: options for someoneElsesRoom. */
async function enterRoom(page, room = {}) {
  if (!room.video) {
    needsVideoPlayback(page) // the sample video; the YouTube tests bring their own player
  }
  const backend = await fakeBackend(page, {
    signedInAs: gita,
    rooms: [
      someoneElsesRoom(CODE, { video: SAMPLE_VIDEO_URL, videoTitle: 'Sample clip', ...room }),
    ],
  })
  await page.goto(`/rooms/${CODE}`)
  await expect(page.getByText('Live', { exact: true })).toBeVisible()
  return backend
}

/** The same, once the paused video is ready to be played. */
async function enterPausedRoom(page, room = {}) {
  const backend = await enterRoom(page, room)
  await expect(control(page, 'Play')).toBeEnabled()
  return backend
}

test.describe('what the viewer does goes to the room', () => {
  test('play, pause and seek are sent to the server with the position', async ({ page }) => {
    const backend = await enterPausedRoom(page)

    await control(page, 'Play').click()
    await expect(control(page, 'Pause')).toBeVisible()
    await expect.poll(() => backend.commands).toHaveLength(1)
    // Made from the state the room was at (version 1)
    expect(backend.commands[0]).toEqual({
      playing: true,
      positionMs: 0,
      version: 1,
      userId: 'guest-1',
    })
    expect(backend.rooms.get(CODE).playback).toMatchObject({ playing: true, version: 2 })

    await expect.poll(() => position(page)).toBeGreaterThan(1)
    await control(page, 'Pause').click()
    await expect.poll(() => backend.commands).toHaveLength(2)
    const stoppedAt = await position(page)
    expect(backend.commands[1].playing).toBe(false)
    expect(Math.abs(backend.commands[1].positionMs / 1000 - stoppedAt)).toBeLessThan(0.1)

    await seekBar(page).fill('5000')
    await expect.poll(() => backend.commands).toHaveLength(3)
    expect(backend.commands[2]).toMatchObject({ playing: false, positionMs: 5000 })
    // The server's answers did not move the player away from where the viewer put it
    await page.waitForTimeout(500)
    expect(await position(page)).toBeCloseTo(5, 1)
    await expect.poll(() => video(page).evaluate((element) => element.paused)).toBe(true)
  })

  test('the player starts at once, and the answer of the server changes nothing', async ({
    page,
  }) => {
    const backend = await enterPausedRoom(page)

    await control(page, 'Play').click()
    await page.waitForTimeout(2_500)

    // One command, no echo; and the video ran on without a jump
    expect(backend.commands).toHaveLength(1)
    expect(await distance(page, backend)).toBeLessThan(0.3)
    await expect(control(page, 'Pause')).toBeVisible()
  })

  test("the server's reason is shown when it refuses, and the player goes back", async ({
    page,
  }) => {
    const backend = await enterPausedRoom(page)
    backend.refuseCommands('Only the host can control playback in this room')

    await control(page, 'Play').click()

    await expect(page.getByRole('alert')).toHaveText(
      'Only the host can control playback in this room',
    )
    await expect(control(page, 'Play')).toBeVisible()
    await expect.poll(() => video(page).evaluate((element) => element.paused)).toBe(true)
    expect(backend.rooms.get(CODE).playback.playing).toBe(false)
  })
})

test.describe('what others do happens here', () => {
  test('play: starts at the same place, by the clock of the server', async ({ page }) => {
    const backend = await enterPausedRoom(page)

    backend.someoneSendsPlayback(CODE, { playing: true, at: 1 })

    await expect(control(page, 'Pause')).toBeVisible()
    await expect.poll(() => distance(page, backend)).toBeLessThan(0.3)
    expect(backend.commands).toEqual([]) // following is not an action
  })

  test('pause: stops on the same picture', async ({ page }) => {
    const backend = await enterPausedRoom(page)
    backend.someoneSendsPlayback(CODE, { playing: true, at: 1 })
    await expect(control(page, 'Pause')).toBeVisible()

    backend.someoneSendsPlayback(CODE, { playing: false, at: 3.2 })

    await expect(control(page, 'Play')).toBeVisible()
    await expect.poll(() => position(page)).toBeCloseTo(3.2, 1)
    await expect.poll(() => video(page).evaluate((element) => element.paused)).toBe(true)
    expect(backend.commands).toEqual([])
  })

  test('seek: jumps along and keeps playing', async ({ page }) => {
    const backend = await enterPausedRoom(page)
    backend.someoneSendsPlayback(CODE, { playing: true, at: 0 })
    await expect(control(page, 'Pause')).toBeVisible()

    backend.someoneSendsPlayback(CODE, { playing: true, at: 5 })

    await expect.poll(() => position(page)).toBeGreaterThan(5)
    await expect.poll(() => distance(page, backend)).toBeLessThan(0.3)
    await expect(control(page, 'Pause')).toBeVisible()
    expect(backend.commands).toEqual([])
  })

  test('the players stay together while the video runs', async ({ page }) => {
    const backend = await enterPausedRoom(page)
    backend.someoneSendsPlayback(CODE, { playing: true, at: 0 })
    await expect(control(page, 'Pause')).toBeVisible()

    await page.waitForTimeout(5_000)

    // (Polled: one measurement can catch a busy machine in the middle of a correction)
    await expect.poll(() => distance(page, backend)).toBeLessThan(0.15)
    expect(backend.commands).toEqual([])
  })
})

test.describe('joining late', () => {
  test('a playing room is joined where it is by now', async ({ page }) => {
    // Playing from 0:01, for two seconds already
    const backend = await enterRoom(page, { playback: { playing: true, at: 1, ago: 2_000 } })

    await expect(control(page, 'Pause')).toBeVisible()
    await expect.poll(() => position(page)).toBeGreaterThan(3)
    await expect.poll(() => distance(page, backend)).toBeLessThan(0.3)
    expect(backend.commands).toEqual([])
  })

  test('a paused room is joined on the picture where it was paused', async ({ page }) => {
    await enterPausedRoom(page, { playback: { playing: false, at: 6.4 } })

    await expect.poll(() => position(page)).toBeCloseTo(6.4, 1)
    await expect(player(page)).toContainText('0:06 / 0:09')
  })

  test('a room whose video is over shows the end', async ({ page }) => {
    const backend = await enterRoom(page, { playback: { playing: true, at: 5, ago: 60_000 } })

    await expect(control(page, 'Play again')).toBeVisible()
    await page.waitForTimeout(1_500)
    await expect(control(page, 'Play again')).toBeVisible() // and it does not start over
    expect(backend.commands).toEqual([])
  })
})

test.describe('the end of the video', () => {
  test('playing again starts it from the beginning for everyone', async ({ page }) => {
    const backend = await enterPausedRoom(page, { playback: { playing: false, at: 8.4 } })

    await control(page, 'Play').click()
    await expect(control(page, 'Play again')).toBeVisible()
    expect(backend.commands).toHaveLength(1) // reaching the end is not an action

    await control(page, 'Play again').click()
    await expect(control(page, 'Pause')).toBeVisible()
    await expect.poll(() => backend.commands.at(-1)).toMatchObject({ playing: true, positionMs: 0 })
    await expect.poll(() => distance(page, backend)).toBeLessThan(0.3)
  })
})

test.describe('a room where only the host controls playback', () => {
  test('a guest follows the host and cannot play, pause or seek', async ({ page }) => {
    const backend = await enterRoom(page, { playbackControl: 'HOST_ONLY' })

    await expect(page.getByText('Only the host can play, pause and seek.')).toBeVisible()
    await expect(seekBar(page)).toBeDisabled()
    await expect(control(page, 'Play')).toBeDisabled()

    backend.someoneSendsPlayback(CODE, { playing: true, at: 1 })

    await expect(control(page, 'Pause')).toBeVisible()
    await expect(control(page, 'Pause')).toBeDisabled()
    await video(page).click({ force: true }) // clicking the picture does nothing either
    await page.keyboard.press('k')
    await page.waitForTimeout(600)
    await expect.poll(() => video(page).evaluate((element) => element.paused)).toBe(false)
    await expect.poll(() => distance(page, backend)).toBeLessThan(0.3)
    expect(backend.commands).toEqual([])

    // Their own volume is theirs
    await control(page, 'Mute').click()
    await expect.poll(() => video(page).evaluate((element) => element.muted)).toBe(true)
  })
})

test.describe('losing the connection', () => {
  test('play and seek are off while disconnected, and the page catches up afterwards', async ({
    page,
  }) => {
    const backend = await enterPausedRoom(page)

    backend.dropConnections(CODE)
    await expect(page.getByText('Not connected: play, pause and seek work again')).toBeVisible()
    await expect(control(page, 'Play')).toBeDisabled()
    await expect(seekBar(page)).toBeDisabled()

    // Meanwhile the room starts playing; this page hears nothing of it
    backend.someoneSendsPlayback(CODE, { playing: true, at: 0 })

    await expect(page.getByText('Live', { exact: true })).toBeVisible({ timeout: 10_000 })
    await expect(control(page, 'Pause')).toBeVisible()
    await expect.poll(() => distance(page, backend)).toBeLessThan(0.3)
  })
})

test.describe('YouTube', () => {
  const youtube = (page) => page.getByTestId('youtube-player')
  const PLAYING = '1'
  const PAUSED = '2'

  async function enterYouTubeRoom(page, room = {}) {
    const backend = await enterRoom(page, { video: YOUTUBE_URL, ...room })
    await expect(youtube(page)).toBeVisible()
    await expect(player(page)).toContainText('/ 3:32') // ready
    return backend
  }

  test('follows the room and sends what the viewer does, like any other video', async ({
    page,
  }) => {
    const backend = await enterYouTubeRoom(page)

    backend.someoneSendsPlayback(CODE, { playing: true, at: 60 })
    await expect(youtube(page)).toHaveAttribute('data-state', PLAYING)
    await expect(player(page)).toContainText(/1:0\d \/ 3:32/)

    await control(page, 'Pause').click()
    await expect(youtube(page)).toHaveAttribute('data-state', PAUSED)
    await expect.poll(() => backend.commands).toHaveLength(1)
    expect(backend.commands[0].playing).toBe(false)
    expect(backend.commands[0].positionMs).toBeGreaterThanOrEqual(60_000)
    expect(backend.commands[0].positionMs).toBeLessThan(66_000)
  })

  test("a click inside YouTube's own player counts as the viewer's play or pause", async ({
    page,
  }) => {
    const backend = await enterYouTubeRoom(page)
    await page.waitForTimeout(1_200) // the page has left the player alone for a moment

    await youtube(page).click()

    await expect.poll(() => backend.commands).toHaveLength(1)
    expect(backend.commands[0].playing).toBe(true)
    expect(backend.commands[0].positionMs).toBeLessThan(500)
    expect(backend.rooms.get(CODE).playback.playing).toBe(true)
    await expect(control(page, 'Pause')).toBeVisible()
  })

  test('that click is undone for a guest who may not control playback', async ({ page }) => {
    const backend = await enterYouTubeRoom(page, { playbackControl: 'HOST_ONLY' })
    backend.someoneSendsPlayback(CODE, { playing: true, at: 60 })
    await expect(youtube(page)).toHaveAttribute('data-state', PLAYING)
    await page.waitForTimeout(1_200)

    await youtube(page).click() // pauses YouTube's player

    await expect(youtube(page)).toHaveAttribute('data-state', PLAYING) // started again
    expect(backend.commands).toEqual([])
    expect(backend.rooms.get(CODE).playback.playing).toBe(true)
  })
})

test.describe('a browser that does not start videos without a click', () => {
  // Browsers refuse to start a video with sound on a page the visitor has not clicked on yet,
  // for example one opened from an invite link or reloaded. The sample video is silent, which
  // browsers always allow, so the rule itself is imitated here.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      let hasClicked = false
      window.addEventListener('pointerdown', (event) => (hasClicked ||= event.isTrusted), true)
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function playIfAllowed() {
        return hasClicked
          ? play.call(this)
          : Promise.reject(new DOMException('The user has not interacted yet', 'NotAllowedError'))
      }
    })
  })

  test('a playing room asks for a click, then is joined where it is', async ({ page }) => {
    const backend = await enterRoom(page, { playback: { playing: true, at: 0, ago: 1_000 } })

    const join = player(page).getByRole('button', { name: 'Join playback' })
    await expect(join).toBeVisible()
    await expect(
      page.getByText('Your browser needs a click before it starts the video'),
    ).toBeVisible()
    await expect.poll(() => video(page).evaluate((element) => element.paused)).toBe(true)

    await join.click()

    await expect(join).toBeHidden()
    await expect(control(page, 'Pause')).toBeVisible()
    await expect.poll(() => distance(page, backend)).toBeLessThan(0.3)
    // Being held up by the browser was not a pause for the room, and joining in is not a play
    expect(backend.commands).toEqual([])
  })

  test('a paused room needs no click', async ({ page }) => {
    await enterPausedRoom(page, { playback: { playing: false, at: 4 } })

    await expect(player(page).getByRole('button', { name: 'Join playback' })).toHaveCount(0)
  })

  test('the prompt goes away when the room pauses', async ({ page }) => {
    const backend = await enterRoom(page, { playback: { playing: true, at: 0, ago: 1_000 } })
    const join = player(page).getByRole('button', { name: 'Join playback' })
    await expect(join).toBeVisible()

    backend.someoneSendsPlayback(CODE, { playing: false, at: 4 })

    await expect(join).toBeHidden()
    await expect.poll(() => position(page)).toBeCloseTo(4, 1)
  })
})
