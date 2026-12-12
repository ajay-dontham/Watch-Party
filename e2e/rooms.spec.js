import { expect, test } from './support/test'
import { fakeBackend, someoneElsesRoom } from './support/fakeBackend'

const gita = { userId: 'guest-1', displayName: 'Gita', guest: true }
const people = (page) => page.getByRole('region', { name: 'In the room' }).getByRole('listitem')

test.describe('hosting', () => {
  test('a visitor goes from the home page to hosting their own room', async ({ page }) => {
    await fakeBackend(page)
    await page.goto('/')
    await page.getByRole('main').getByRole('link', { name: 'Create a watch party' }).click()

    // Not signed in yet: a name first, then straight on to creating the room
    await page.getByLabel('Your name').fill('Gita')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByLabel('Room name')).toHaveValue("Gita's watch party")

    await page.getByLabel('Room name').fill('Friday movie night')
    await page.getByRole('radio', { name: 'Only me' }).check()
    await page.getByRole('button', { name: 'Create room' }).click()

    await expect(page).toHaveURL('/rooms/NEW234')
    await expect(page.getByRole('heading', { level: 1, name: 'Friday movie night' })).toBeVisible()
    await expect(page.getByText('Hosted by you. Only the host controls the video.')).toBeVisible()
    await expect(people(page)).toHaveText(['GGitaHostYouGuest'])
  })

  test('the host sees friends arrive and can copy the invite', async ({
    page,
    context,
    browserName,
  }) => {
    // Only Chromium lets a test read the clipboard back; copying itself works everywhere
    const canReadClipboard = browserName === 'chromium'
    if (canReadClipboard) {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    }
    const backend = await fakeBackend(page, { signedInAs: gita })
    await page.goto('/rooms/new')
    await page.getByRole('button', { name: 'Create room' }).click()
    await expect(people(page)).toHaveCount(1)

    await page.getByRole('button', { name: 'Copy link' }).click()
    await expect(page.getByRole('button', { name: 'Link copied' })).toBeVisible()
    if (canReadClipboard) {
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        'http://localhost:5180/rooms/NEW234',
      )
    }

    await expect(page.getByText('Live', { exact: true })).toBeVisible()
    backend.addParticipant('NEW234', 'Ravi')

    await expect(people(page)).toHaveText(['GGitaHostYouGuest', 'RRaviGuest'])
    await expect(page.getByText('2 of 4')).toBeVisible()
  })

  test('ending the watch party needs confirmation and closes the room', async ({ page }) => {
    const backend = await fakeBackend(page, { signedInAs: gita })
    await page.goto('/rooms/new')
    await page.getByRole('button', { name: 'Create room' }).click()
    await expect(page).toHaveURL('/rooms/NEW234')

    await page.getByRole('button', { name: 'End watch party' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Stay' }).click()
    // As a person would: wait for the question to go away. While it fades out it still has its
    // own "End watch party" button, and the rest of the page is hidden from the accessibility
    // tree, so asking for that button by name too early finds the one in the closing dialog.
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(page).toHaveURL('/rooms/NEW234')
    expect(backend.rooms.has('NEW234')).toBe(true)

    await page.getByRole('button', { name: 'End watch party' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'End watch party' }).click()

    await expect(page).toHaveURL('/')
    expect(backend.rooms.has('NEW234')).toBe(false)
  })
})

test.describe('joining', () => {
  test('with a code typed in lower case', async ({ page }) => {
    await fakeBackend(page, { signedInAs: gita, rooms: [someoneElsesRoom('ABC234')] })
    await page.goto('/join')

    await page.getByLabel('Room code').fill('abc234')
    await page.getByRole('button', { name: 'Join room' }).click()

    await expect(page).toHaveURL('/rooms/ABC234')
    await expect(page.getByText('Hosted by Ravi. Everyone can control the video.')).toBeVisible()
    await expect(people(page)).toHaveText(['RRaviHost', 'GGitaYouGuest'])
  })

  test('explains a wrong code and a full room', async ({ page }) => {
    await fakeBackend(page, {
      signedInAs: gita,
      rooms: [someoneElsesRoom('FULL22', { others: ['Meera', 'Arun', 'Dev'] })],
    })
    await page.goto('/join')

    await page.getByLabel('Room code').fill('nope')
    await page.getByRole('button', { name: 'Join room' }).click()
    await expect(page.getByText('Room codes are 6 letters and numbers')).toBeVisible()

    await page.getByLabel('Room code').fill('ZZZZZZ')
    await page.getByRole('button', { name: 'Join room' }).click()
    await expect(page.getByRole('alert')).toContainText("couldn't find a room with that code")

    await page.getByLabel('Room code').fill('FULL22')
    await page.getByRole('button', { name: 'Join room' }).click()
    await expect(page.getByRole('alert')).toContainText('That room is full')
    await expect(page).toHaveURL('/join')
  })

  test('through an invite link, even before signing in', async ({ page }) => {
    await fakeBackend(page, { rooms: [someoneElsesRoom('ABC234')] })
    await page.goto('/rooms/ABC234')

    await page.getByLabel('Your name').fill('Gita')
    await page.getByRole('button', { name: 'Continue' }).click()

    await expect(page).toHaveURL('/rooms/ABC234')
    await expect(people(page)).toHaveText(['RRaviHost', 'GGitaYouGuest'])

    // Reloading keeps them in the room
    await page.reload()
    await expect(people(page)).toHaveText(['RRaviHost', 'GGitaYouGuest'])
  })

  test('leaving returns home and really leaves the room', async ({ page }) => {
    const backend = await fakeBackend(page, {
      signedInAs: gita,
      rooms: [someoneElsesRoom('ABC234')],
    })
    await page.goto('/rooms/ABC234')
    await expect(people(page)).toHaveCount(2)

    await page.getByRole('button', { name: 'Leave room' }).click()

    await expect(page).toHaveURL('/')
    expect(backend.rooms.get('ABC234').participants.map((p) => p.displayName)).toEqual(['Ravi'])
    // Stays out: nothing joins again in the background
    await page.waitForTimeout(1_000)
    expect(backend.rooms.get('ABC234').participants).toHaveLength(1)
  })
})

test.describe('a room that is no longer there', () => {
  test('tells people when the watch party ends while they are in it', async ({ page }) => {
    const backend = await fakeBackend(page, {
      signedInAs: gita,
      rooms: [someoneElsesRoom('ABC234')],
    })
    await page.goto('/rooms/ABC234')
    await expect(people(page)).toHaveCount(2)

    backend.closeRoom('ABC234')

    await expect(page.getByRole('heading', { name: 'This watch party has ended' })).toBeVisible({
      timeout: 10_000,
    })
    await page.getByRole('main').getByRole('link', { name: 'Join with a code' }).click()
    await expect(page).toHaveURL('/join')
  })

  test('explains an invite link to a room that does not exist or is full', async ({ page }) => {
    await fakeBackend(page, {
      signedInAs: gita,
      rooms: [someoneElsesRoom('FULL22', { others: ['Meera', 'Arun', 'Dev'] })],
    })

    await page.goto('/rooms/GONE22')
    await expect(page.getByRole('heading', { name: "We couldn't find that room" })).toBeVisible()

    await page.goto('/rooms/FULL22')
    await expect(page.getByRole('heading', { name: 'This room is full' })).toBeVisible()
  })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the room fits the screen', async ({ page }) => {
    await fakeBackend(page, {
      signedInAs: gita,
      rooms: [someoneElsesRoom('ABC234', { others: ['Meera with a very long display name here'] })],
    })
    await page.goto('/rooms/ABC234')
    await expect(people(page)).toHaveCount(3)

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBe(0)
  })
})
