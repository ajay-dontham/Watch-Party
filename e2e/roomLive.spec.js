import { expect, test } from './support/test'
import { fakeBackend, someoneElsesRoom } from './support/fakeBackend'

// The live connection of the room page, against a fake backend that speaks STOMP over a
// (mocked) WebSocket and plays everyone else in the room.

const gita = { userId: 'guest-1', displayName: 'Gita', guest: true }
const people = (page) => page.getByRole('region', { name: 'In the room' }).getByRole('listitem')
const live = (page) => page.getByText('Live', { exact: true })

async function enterRoom(page, options = {}) {
  const backend = await fakeBackend(page, {
    signedInAs: gita,
    rooms: [someoneElsesRoom('ABC234')],
    ...options,
  })
  // On connecting, the page asks for the room once to catch up. Wait until that is over: an
  // event that arrives while it is still on its way makes the page ask again (by design), and
  // tests here count requests.
  const caughtUp = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' && response.url().endsWith('/api/rooms/ABC234'),
  )
  await page.goto('/rooms/ABC234')
  await expect(live(page)).toBeVisible()
  await (await caughtUp).finished()
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)))
  return backend
}

test('connects once, with the token in the CONNECT frame and not in the address', async ({
  page,
}) => {
  const backend = await enterRoom(page)

  expect(backend.connectionCount('ABC234')).toBe(1)
  expect(backend.socketLog).toHaveLength(1)
  const [{ url, connectHeaders }] = backend.socketLog
  expect(new URL(url).pathname).toBe('/ws')
  expect(new URL(url).search).toBe('')
  expect(url).not.toContain('token')
  expect(connectHeaders.Authorization).toBe('Bearer fake-access-token-for-guest-1')
  expect(connectHeaders.room).toBe('ABC234')
})

test('shows people the moment they join or leave', async ({ page }) => {
  const backend = await enterRoom(page)

  backend.addParticipant('ABC234', 'Meera')
  await expect(people(page)).toHaveText(['RRaviHost', 'GGitaYouGuest', 'MMeeraGuest'])
  await expect(page.getByText('3 of 4')).toBeVisible()

  backend.removeParticipant('ABC234', 'Meera')
  await expect(people(page)).toHaveText(['RRaviHost', 'GGitaYouGuest'])

  // These came as events: the page asked for the room only once, when it connected
  expect(backend.requests.filter((request) => request === 'GET /api/rooms/ABC234')).toHaveLength(1)
})

test('warns with a countdown while the host is away, and stops when they return', async ({
  page,
}) => {
  const backend = await enterRoom(page)

  backend.hostDisconnects('ABC234', 30)

  const notice = page.getByRole('main').getByRole('status')
  await expect(notice).toContainText('The host has disconnected.')
  await expect(notice).toContainText(/ends in 0:(30|29|28) unless they come back/)
  await expect(notice).toContainText(/ends in 0:2[5-7] unless/, { timeout: 6_000 }) // it counts down

  backend.hostReturns('ABC234')
  await expect(page.getByText('The host has disconnected.')).toBeHidden()
  await expect(people(page)).toHaveCount(2) // and the room carries on
})

test('says why the watch party ended when the host does not return', async ({ page }) => {
  const backend = await enterRoom(page)

  backend.hostDisconnects('ABC234', 2)
  await expect(page.getByText('The host has disconnected.')).toBeVisible()
  backend.closeRoom('ABC234', 'HOST_TIMEOUT')

  await expect(page.getByRole('heading', { name: 'This watch party has ended' })).toBeVisible()
  await expect(
    page.getByText('The host was disconnected for too long, so the room closed.'),
  ).toBeVisible()
  // It does not try to come back to a room that is gone
  await page.waitForTimeout(3_000)
  expect(backend.socketLog).toHaveLength(1)
})

test('reconnects by itself after the connection drops, and catches up', async ({ page }) => {
  const backend = await enterRoom(page)

  backend.dropConnections('ABC234')
  await expect(page.getByRole('main').getByRole('status')).toContainText(
    'Connection lost. Reconnecting…',
  )
  await expect(people(page)).toHaveCount(2) // the room stays on screen meanwhile

  // Someone joins while this page is disconnected: no event can reach it
  backend.addParticipant('ABC234', 'Meera', { silently: true })

  await expect(live(page)).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText('Connection lost.')).toBeHidden()
  await expect(people(page)).toHaveText(['RRaviHost', 'GGitaYouGuest', 'MMeeraGuest'])
  expect(backend.connectionCount('ABC234')).toBe(1) // one connection, not two
  expect(backend.socketLog).toHaveLength(2)
})

test('notices on reconnecting that the room closed while it was disconnected', async ({ page }) => {
  const backend = await enterRoom(page)

  backend.dropConnections('ABC234')
  backend.rooms.delete('ABC234') // closed without this page hearing about it

  await expect(page.getByRole('heading', { name: 'This watch party has ended' })).toBeVisible({
    timeout: 10_000,
  })
})

test('closes its connection when the page is left, and reopens one when coming back', async ({
  page,
}) => {
  const backend = await enterRoom(page)

  await page.getByRole('banner').getByRole('link', { name: 'Watch Party' }).click()
  await expect(page).toHaveURL('/')
  await expect.poll(() => backend.connectionCount('ABC234')).toBe(0)

  await page.goBack()
  await expect(live(page)).toBeVisible()
  expect(backend.connectionCount('ABC234')).toBe(1)
})

test.describe('with two tabs', () => {
  test('both stay connected, and leaving in one ends the room in the other', async ({
    context,
  }) => {
    const backend = await fakeBackend(context, {
      signedInAs: gita,
      rooms: [someoneElsesRoom('ABC234')],
    })
    const first = await context.newPage()
    const second = await context.newPage()
    await first.goto('/rooms/ABC234')
    await second.goto('/rooms/ABC234')
    await expect(live(first)).toBeVisible()
    await expect(live(second)).toBeVisible()
    expect(backend.connectionCount('ABC234')).toBe(2)
    await expect(people(second)).toHaveText(['RRaviHost', 'GGitaYouGuest']) // listed once

    await first.getByRole('button', { name: 'Leave room' }).click()

    await expect(first).toHaveURL('/')
    await expect(
      second.getByRole('heading', { name: 'You are no longer in this room' }),
    ).toBeVisible()
    await expect(second.getByRole('button', { name: 'Rejoin the room' })).toBeVisible()
    expect(backend.connectionCount('ABC234')).toBe(0)
  })
})

test('a host ending the party goes home without being told "the party has ended"', async ({
  page,
}) => {
  const backend = await fakeBackend(page, { signedInAs: gita })
  await page.goto('/rooms/new')
  await page.getByRole('button', { name: 'Create room' }).click()
  await expect(live(page)).toBeVisible()
  let sawEnded = false
  const watcher = page
    .getByRole('heading', { name: 'This watch party has ended' })
    .waitFor({ state: 'visible', timeout: 4_000 })
    .then(() => (sawEnded = true))
    .catch(() => {})

  await page.getByRole('button', { name: 'End watch party' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'End watch party' }).click()

  await expect(page).toHaveURL('/')
  await watcher
  expect(sawEnded).toBe(false)
  expect(backend.rooms.has('NEW234')).toBe(false)
})

test.describe('who is connected', () => {
  test('someone who loses their connection is shown as away, and as back when they return', async ({
    page,
  }) => {
    const backend = await enterRoom(page, {
      rooms: [someoneElsesRoom('ABC234', { others: ['Meera'] })],
    })
    await expect(people(page)).toHaveText(['RRaviHost', 'MMeeraGuest', 'GGitaYouGuest'])

    backend.participantGoesOffline('ABC234', 'Meera')
    await expect(people(page)).toHaveText(['RRaviHost', 'MMeeraAwayGuest', 'GGitaYouGuest'])

    backend.participantComesBack('ABC234', 'Meera')
    await expect(people(page)).toHaveText(['RRaviHost', 'MMeeraGuest', 'GGitaYouGuest'])
  })

  test('someone who stays away is removed, and their place is free again', async ({ page }) => {
    const backend = await enterRoom(page, {
      rooms: [someoneElsesRoom('ABC234', { others: ['Meera'] })],
    })
    backend.participantGoesOffline('ABC234', 'Meera')
    await expect(page.getByText('3 of 4')).toBeVisible()

    backend.removeParticipant('ABC234', 'Meera') // what the backend does after its grace period

    await expect(people(page)).toHaveText(['RRaviHost', 'GGitaYouGuest'])
    await expect(page.getByText('2 of 4')).toBeVisible()
  })

  test('the viewer sees themselves as present from the start', async ({ page }) => {
    await enterRoom(page)

    await expect(people(page)).toHaveText(['RRaviHost', 'GGitaYouGuest'])
    await expect(page.getByText('Away')).toHaveCount(0)
  })
})

test.describe('the host being away already', () => {
  test('someone who joins then is told at once, with the time that is left', async ({ page }) => {
    const backend = await fakeBackend(page, {
      signedInAs: gita,
      rooms: [someoneElsesRoom('ABC234')],
    })
    backend.hostDisconnects('ABC234', 25, { silently: true }) // before this page was there to hear it

    await page.goto('/rooms/ABC234')

    const notice = page.getByRole('main').getByRole('status')
    await expect(notice).toContainText('The host has disconnected.')
    // The fake server's clock is 95 seconds ahead of the browser's: the countdown is right anyway
    await expect(notice).toContainText(/ends in 0:(2[0-5]) unless they come back/)
    await expect(people(page)).toHaveText(['RRaviAwayHost', 'GGitaYouGuest'])

    backend.hostReturns('ABC234')
    await expect(page.getByText('The host has disconnected.')).toBeHidden()
    await expect(people(page)).toHaveText(['RRaviHost', 'GGitaYouGuest'])
  })

  test('someone whose connection was down when the host left learns it on reconnecting', async ({
    page,
  }) => {
    const backend = await enterRoom(page)

    backend.dropConnections('ABC234')
    await expect(page.getByText('Connection lost. Reconnecting…')).toBeVisible()
    backend.hostDisconnects('ABC234', 25, { silently: true })

    await expect(live(page)).toBeVisible({ timeout: 10_000 })
    await expect(page.getByRole('main').getByRole('status')).toContainText(
      'The host has disconnected.',
    )
  })

  test('a host is never told that the host has disconnected', async ({ page }) => {
    await fakeBackend(page, { signedInAs: gita })
    await page.goto('/rooms/new')
    await page.getByRole('button', { name: 'Create room' }).click()

    await expect(live(page)).toBeVisible()
    await expect(page.getByText('The host has disconnected.')).toHaveCount(0)
    await expect(people(page)).toHaveText(['GGitaHostYouGuest'])
  })
})

test.describe('being removed for staying away', () => {
  test('says what happened and gets the viewer back in with one click', async ({ page }) => {
    const backend = await enterRoom(page)

    backend.removeForBeingAway('ABC234')

    await expect(
      page.getByRole('heading', { level: 1, name: 'You are no longer in this room' }),
    ).toBeVisible()
    await expect(
      page.getByText(/disconnected for too long and your place was given up/),
    ).toBeVisible()

    await page.getByRole('button', { name: 'Rejoin the room' }).click()

    await expect(page.getByRole('heading', { level: 1, name: "Ravi's movie night" })).toBeVisible()
    await expect(live(page)).toBeVisible()
    await expect(people(page)).toHaveText(['RRaviHost', 'GGitaYouGuest'])
  })
})
