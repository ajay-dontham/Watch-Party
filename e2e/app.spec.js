import { fakeBackend, someoneElsesRoom } from './support/fakeBackend'
import { expect, needsTabToReachLinks, test } from './support/test'

// The production build as a whole: what is downloaded when, what happens when a download
// fails, and what the browser tab is called.

const gita = { userId: 'guest-1', displayName: 'Gita', guest: true }
const CODE = 'ABC234'
const ROOM_CODE = /\/assets\/RoomPage-[\w-]+\.js$/

test.describe('downloading pages on demand', () => {
  test('the first visit does not wait for the room or the forms', async ({ page }) => {
    await fakeBackend(page)

    // What index.html itself asks for: the app, React, and the styles. (Once the home page is
    // on screen and the browser is idle, the app fetches the rest in the background.)
    const html = await (await page.request.get('/')).text()
    const upFront = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map(
      ([, address]) => address,
    )

    expect(upFront.length).toBeGreaterThan(0)
    expect(upFront.join(' ')).toMatch(/index-/)
    expect(upFront.join(' ')).not.toMatch(/RoomPage|LoginPage|schemas|hls/)

    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })

  test('the room code is fetched when someone goes to a room, and hls.js only for a stream', async ({
    page,
  }) => {
    const scripts = []
    page.on('request', (request) => {
      if (request.resourceType() === 'script') {
        scripts.push(new URL(request.url()).pathname)
      }
    })
    await fakeBackend(page, { signedInAs: gita, rooms: [someoneElsesRoom(CODE)] })

    await page.goto(`/rooms/${CODE}`)
    await expect(page.getByText('Live', { exact: true })).toBeVisible()

    expect(scripts.some((path) => ROOM_CODE.test(path))).toBe(true)
    expect(scripts.some((path) => /hls/.test(path))).toBe(false)

    await page.getByLabel('Video link').fill('https://streams.example/live/master.m3u8')
    await page.getByRole('button', { name: 'Watch this' }).click()
    await expect
      .poll(() => scripts.some((path) => /\/assets\/hls-[\w-]+\.js$/.test(path)))
      .toBe(true)
  })

  test('a page whose code is still on its way shows a loading bar meanwhile', async ({ page }) => {
    await fakeBackend(page, { signedInAs: gita })
    // The create page's code arrives slowly, also when the app fetches it ahead of time
    let release
    const held = new Promise((resolve) => {
      release = resolve
    })
    await page.route(/\/assets\/CreateRoomPage-[\w-]+\.js$/, async (route) => {
      await held
      await route.fallback()
    })
    await page.goto('/')

    await page
      .getByRole('main')
      .getByRole('link', { name: /create a music party/i })
      .click()

    // The home page stays until the next one is ready, with the bar saying it is coming
    await expect(page.getByRole('progressbar', { name: 'Loading the page' })).toBeVisible()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Press play together.' }),
    ).toBeVisible()
    release()
    await expect(page.getByRole('heading', { name: 'Create a music party' })).toBeVisible()
    await expect(page.getByRole('progressbar', { name: 'Loading the page' })).toHaveCount(0)
  })

  test('going to a page whose code is already there is immediate', async ({ page }) => {
    await fakeBackend(page)
    // The app fetches the other pages once the browser is idle. (Listening from before the page
    // opens: a quick browser has fetched them by the time the page is on screen.)
    const fetched = page.waitForResponse((response) => /LoginPage/.test(response.url()))
    await page.goto('/')
    await fetched

    await page.getByRole('banner').getByRole('link', { name: 'Sign in' }).click()

    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible()
    await expect(page.getByLabel('Email')).toBeFocused()
  })
})

test.describe('when the code of a page cannot be downloaded', () => {
  // The browser and the router both report the failed download
  // (Firefox logs the error as an object, which reaches a test as "JSHandle@object")
  test.use({
    expectedErrors: [/dynamically imported module|module script|Failed to fetch|JSHandle@object/i],
  })

  test('says so, keeps the rest of the app usable, and a reload gets the page', async ({
    page,
  }) => {
    await fakeBackend(page, { signedInAs: gita, rooms: [someoneElsesRoom(CODE)] })
    await page.route(ROOM_CODE, (route) => route.abort('failed')) // as if offline, or replaced by a release

    await page.goto(`/rooms/${CODE}`)

    await expect(
      page.getByRole('heading', { level: 1, name: "This page didn't load" }),
    ).toBeVisible()
    await expect(page.getByText('Check your connection and reload.')).toBeVisible()
    await expect(page).toHaveTitle("This page didn't load · Watch Party")

    await page.unroute(ROOM_CODE)
    await page.getByRole('button', { name: 'Reload the page' }).click()

    await expect(page.getByRole('heading', { level: 1, name: "Ravi's movie night" })).toBeVisible()
    await expect(page.getByText('Live', { exact: true })).toBeVisible()
  })
})

test.describe('the name of the browser tab', () => {
  test('follows the visitor through the app', async ({ page }) => {
    await fakeBackend(page, { rooms: [someoneElsesRoom(CODE)] })

    await page.goto('/')
    await expect(page).toHaveTitle('Watch Party')

    await page.getByRole('banner').getByRole('link', { name: 'Sign in' }).click()
    await expect(page).toHaveTitle('Sign in · Watch Party')

    await page.goto(`/rooms/${CODE}`) // not signed in: guest entry first
    await expect(page).toHaveTitle('What should we call you? · Watch Party')
    await page.getByLabel('Your name').fill('Gita')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page).toHaveTitle("Ravi's movie night · Watch Party")

    await page.getByRole('button', { name: 'Leave room' }).click()
    await expect(page).toHaveTitle('Watch Party')

    await page.goto('/nowhere')
    await expect(page).toHaveTitle("We couldn't find that page · Watch Party")
  })
})

test.describe('moving through the app with the keyboard', () => {
  test('focus follows to the new page instead of staying in the header', async ({
    page,
    browserName,
  }) => {
    await fakeBackend(page, { signedInAs: gita })
    await page.goto('/join')
    await expect(page.getByLabel('Room code')).toBeFocused() // the form's first field

    await page.getByRole('banner').getByRole('link', { name: 'Watch Party' }).focus()
    await page.keyboard.press('Enter')

    await expect(page).toHaveURL('/')
    await expect(page.locator('#main')).toBeFocused()
    // ...so the next Tab goes into the page, not back through the header
    needsTabToReachLinks(browserName)
    await page.keyboard.press('Tab')
    expect(
      await page.evaluate(() => document.querySelector('#main').contains(document.activeElement)),
    ).toBe(true)
  })
})
