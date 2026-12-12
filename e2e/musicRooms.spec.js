import { expect, test } from './support/test'
import { fakeBackend, someoneElsesRoom } from './support/fakeBackend'

// Music rooms beside video rooms, in a real browser: from the home page into a music room, and
// every way a room can be opened at the other type's address.

const gita = { userId: 'guest-1', displayName: 'Gita', guest: true }

test.describe('music parties', () => {
  test('a visitor goes from the home page to hosting a music party', async ({ page }) => {
    await fakeBackend(page)
    await page.goto('/')
    await page
      .getByRole('article', { name: /listen to music together/i })
      .getByRole('link', { name: 'Create a music party' })
      .click()

    // A name first, then straight on to creating the music party
    await page.getByLabel('Your name').fill('Gita')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Create a music party' }),
    ).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Music Party' })).toBeChecked()
    await expect(page.getByLabel('Room name')).toHaveValue("Gita's music party")

    await page.getByRole('button', { name: 'Create room' }).click()

    await expect(page).toHaveURL('/music/NEW234')
    await expect(page.getByRole('heading', { level: 1, name: "Gita's music party" })).toBeVisible()
    await expect(page.getByRole('main').getByText('Music Room', { exact: true })).toBeVisible()
    await expect(
      page.getByText('Hosted by you. Everyone can control the music. Everyone can add songs.'),
    ).toBeVisible()
    // The live connection works in music rooms like in video rooms
    await expect(page.getByText('Live', { exact: true })).toBeVisible()
    // The entry transition has gone, and nothing is left over the room
    await expect(page.getByText('Entering Music Room…')).toHaveCount(0)
  })

  test('a music room link opened as a video room lands in the music room', async ({ page }) => {
    const backend = await fakeBackend(page, {
      signedInAs: gita,
      rooms: [someoneElsesRoom('ABC234', { type: 'MUSIC' })],
    })
    await page.goto('/rooms/ABC234')

    await expect(page).toHaveURL('/music/ABC234')
    await expect(page.getByRole('heading', { level: 1, name: "Ravi's music party" })).toBeVisible()
    // Refused as a video room without joining, then joined as a music room
    expect(
      backend.requests.filter((r) => r.startsWith('POST /api/rooms/ABC234/join')),
    ).toHaveLength(2)
  })

  test('a video room opened at a music address lands in the video room', async ({ page }) => {
    await fakeBackend(page, { signedInAs: gita, rooms: [someoneElsesRoom('ABC234')] })
    await page.goto('/music/ABC234')

    await expect(page).toHaveURL('/rooms/ABC234')
    await expect(page.getByRole('heading', { level: 1, name: "Ravi's movie night" })).toBeVisible()
    await expect(page.getByRole('main').getByText('Video Room', { exact: true })).toBeVisible()
  })

  test('joining a video party with a music code says so and offers the music room', async ({
    page,
  }) => {
    await fakeBackend(page, {
      signedInAs: gita,
      rooms: [someoneElsesRoom('ABC234', { type: 'MUSIC' })],
    })
    await page.goto('/join?type=video')
    await page.getByLabel('Room code').fill('abc234')
    await page.getByRole('button', { name: 'Join room' }).click()

    await expect(page.getByRole('alert')).toContainText(
      'That code is for a music room, not a video room.',
    )
    await expect(page).toHaveURL('/join?type=video')

    await page.getByRole('button', { name: /open the music room/i }).click()
    await expect(page).toHaveURL('/music/ABC234')
    await expect(page.getByRole('heading', { level: 1, name: "Ravi's music party" })).toBeVisible()
  })

  test('the music room refuses video playback', async ({ page }) => {
    const backend = await fakeBackend(page, {
      signedInAs: gita,
      rooms: [someoneElsesRoom('ABC234', { type: 'MUSIC' })],
    })
    await page.goto('/music/ABC234')
    await expect(page.getByText('Live', { exact: true })).toBeVisible()

    // No video player, no way to choose a video
    await expect(page.getByRole('button', { name: /choose|change video/i })).toHaveCount(0)
    await expect(page.locator('video')).toHaveCount(0)
    expect(backend.requests.some((r) => r.includes('/video'))).toBe(false)
  })
})

test.describe('entering a room', () => {
  test('shows a music transition while a music room is entered', async ({ page }) => {
    await fakeBackend(page, {
      signedInAs: gita,
      rooms: [someoneElsesRoom('ABC234', { type: 'MUSIC' })],
    })
    // Hold the join answer back, so the transition can be seen
    let release
    const held = new Promise((resolve) => {
      release = resolve
    })
    await page.route('**/api/rooms/ABC234/join**', async (route) => {
      await held
      await route.fallback()
    })

    await page.goto('/music/ABC234')
    await expect(page.getByRole('status')).toContainText('Entering Music Room…')
    // Meanwhile the page behind it cannot be reached with the keyboard
    await expect(page.locator('#root')).toHaveAttribute('inert', '')
    await page.keyboard.press('Tab')
    expect(
      await page.evaluate(() => document.getElementById('root').contains(document.activeElement)),
    ).toBe(false)
    release()

    await expect(page.getByRole('heading', { level: 1, name: "Ravi's music party" })).toBeVisible()
    await expect(page.getByText('Entering Music Room…')).toHaveCount(0)
    await expect(page.locator('#root')).not.toHaveAttribute('inert')
  })

  test('shows a video transition while a video room is entered', async ({ page }) => {
    await fakeBackend(page, { signedInAs: gita, rooms: [someoneElsesRoom('ABC234')] })
    let release
    const held = new Promise((resolve) => {
      release = resolve
    })
    await page.route('**/api/rooms/ABC234/join**', async (route) => {
      await held
      await route.fallback()
    })

    await page.goto('/rooms/ABC234')
    await expect(page.getByRole('status')).toContainText('Entering Video Room…')
    release()

    await expect(page.getByRole('heading', { level: 1, name: "Ravi's movie night" })).toBeVisible()
    await expect(page.getByText('Entering Video Room…')).toHaveCount(0)
  })

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' })

    test('the transition does not animate and leaves as soon as the room is ready', async ({
      page,
    }) => {
      await fakeBackend(page, {
        signedInAs: gita,
        rooms: [someoneElsesRoom('ABC234', { type: 'MUSIC' })],
      })
      await page.goto('/music/ABC234')
      await expect(
        page.getByRole('heading', { level: 1, name: "Ravi's music party" }),
      ).toBeVisible()
      await expect(page.getByText('Entering Music Room…')).toHaveCount(0, { timeout: 500 })

      // Nothing on the home page moves either
      await page.goto('/')
      const moving = await page.evaluate(
        () =>
          document.getAnimations().filter((animation) => animation.playState === 'running').length,
      )
      expect(moving).toBe(0)
    })
  })
})
