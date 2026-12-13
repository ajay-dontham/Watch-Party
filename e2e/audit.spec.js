import AxeBuilder from '@axe-core/playwright'
import {
  fakeBackend,
  SAMPLE_AUDIO_URL,
  SAMPLE_VIDEO_URL,
  someoneElsesRoom,
  TEST_ACCOUNT,
} from './support/fakeBackend'
import { expect, needsVideoPlayback, needsTabToReachLinks, test } from './support/test'

// Two checks of every screen of the app:
//   - it fits phones, tablets and desktops without scrolling sideways;
//   - an automated accessibility check (axe) finds nothing wrong with it.

const gita = { userId: 'guest-1', displayName: 'Gita', guest: true }
const CODE = 'ABC234'
const LONG_NAME = 'Bartholomew-Maximilian von Hohenzollern-Sigmaringen the Third'
const CHAT = [
  ['Ravi', 'welcome everyone, we start in five minutes'],
  ['Meera', `have you seen this? https://example.com/${'a-very-long-address-'.repeat(6)}`],
  ['Ravi', 'Pneumonoultramicroscopicsilicovolcanoconiosis'.repeat(3)],
]

/**
 * Each screen: how to get there, and what shows that it is there.
 * `as`: who is signed in. `room`: options for the room that exists (see someoneElsesRoom).
 */
const SCREENS = [
  { name: 'home', path: '/', heading: 'Press play together.' },
  { name: 'sign in', path: '/login', heading: 'Sign in' },
  { name: 'create account', path: '/register', heading: 'Create your account' },
  { name: 'guest entry', path: '/guest', heading: 'What should we call you?' },
  { name: 'create a room', path: '/rooms/new', as: gita, heading: 'Create a watch party' },
  { name: 'join a room', path: '/join', as: gita, heading: 'Join a watch party' },
  {
    name: 'create a music party',
    path: '/rooms/new?type=music',
    as: gita,
    heading: 'Create a music party',
  },
  { name: 'join a music party', path: '/join?type=music', as: gita, heading: 'Join a music party' },
  {
    name: 'music room playing a song',
    path: `/music/${CODE}`,
    as: gita,
    room: {
      type: 'MUSIC',
      others: ['Meera'],
      music: {
        queue: [
          {
            id: 't1',
            title: `A song with a very long title ${'that goes on and on '.repeat(4)}`,
            artist: 'Somebody with a long name',
            durationMs: 9_000,
            source: { provider: 'DIRECT_URL', url: SAMPLE_AUDIO_URL },
            addedBy: 'host-ravi',
            addedByName: LONG_NAME,
            addedAt: '2026-12-08T10:00:00Z',
          },
        ],
        currentTrackId: 't1',
        playing: false,
        positionMs: 0,
        playbackRate: 1,
        playbackVersion: 1,
        queueVersion: 1,
      },
    },
    heading: "Ravi's music party",
    ready: (page) => page.getByRole('button', { name: 'Play', exact: true }),
  },
  {
    name: 'music room run by its host, with a queue to manage',
    path: `/music/${CODE}`,
    as: { userId: 'host-ravi', displayName: 'Ravi', guest: false },
    room: {
      type: 'MUSIC',
      others: ['Meera'],
      music: {
        queue: [
          ['t1', `A song with a very long title ${'that goes on and on '.repeat(4)}`, 'host-ravi'],
          ['t2', 'Meera’s pick', 'guest-meera'],
          ['t3', 'An upload', 'host-ravi'],
        ].map(([id, title, addedBy]) => ({
          id,
          title,
          durationMs: 9_000,
          source:
            id === 't3'
              ? { provider: 'UPLOAD', url: `/api/rooms/${CODE}/music/file/${id}` }
              : { provider: 'DIRECT_URL', url: `${SAMPLE_AUDIO_URL}?${id}` },
          addedBy,
          addedByName: addedBy === 'host-ravi' ? 'Ravi' : 'Meera',
          addedAt: '2026-12-08T10:00:00Z',
        })),
        currentTrackId: 't1',
        playing: false,
        positionMs: 0,
        playbackRate: 1,
        playbackVersion: 1,
        queueVersion: 3,
      },
    },
    heading: "Ravi's music party",
    ready: (page) => page.getByRole('button', { name: 'Move An upload up' }),
  },
  {
    name: 'music room playing a Spotify song',
    path: `/music/${CODE}`,
    as: gita,
    room: {
      type: 'MUSIC',
      music: {
        queue: [
          {
            id: 's1',
            title: 'Blinding Lights',
            artworkUrl: 'https://image-cdn-ak.spotifycdn.com/image/ab67616d0000',
            source: {
              provider: 'SPOTIFY',
              url: 'https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b',
              providerId: '0VjIjW4GlUZAMYd2vXMi3b',
            },
            addedBy: 'host-ravi',
            addedByName: 'Ravi',
            addedAt: '2026-12-09T10:00:00Z',
          },
        ],
        currentTrackId: 's1',
        playing: false,
        positionMs: 0,
        playbackRate: 1,
        playbackVersion: 1,
        queueVersion: 1,
      },
    },
    heading: "Ravi's music party",
    ready: (page) => page.getByTestId('spotify-embed'),
  },
  {
    name: 'music room with a conversation',
    path: `/music/${CODE}`,
    as: gita,
    room: { type: 'MUSIC', others: ['Meera', LONG_NAME], chat: CHAT },
    heading: "Ravi's music party",
    ready: (page) => page.getByText('Live', { exact: true }),
  },
  { name: 'page not found', path: '/no/such/page', heading: "We couldn't find that page" },
  {
    name: 'room not found',
    path: '/rooms/ZZZ999',
    as: gita,
    heading: "We couldn't find that room",
  },
  {
    name: 'room without a video',
    path: `/rooms/${CODE}`,
    as: gita,
    room: { others: [LONG_NAME] },
    heading: "Ravi's movie night",
    ready: (page) => page.getByText('Live', { exact: true }),
  },
  {
    name: 'room with a video and a conversation',
    path: `/rooms/${CODE}`,
    as: gita,
    room: {
      others: ['Meera', LONG_NAME],
      video: SAMPLE_VIDEO_URL,
      videoTitle: 'T'.repeat(120),
      chat: CHAT,
    },
    heading: "Ravi's movie night",
    ready: (page) => page.getByRole('button', { name: 'Play', exact: true }),
  },
  {
    name: 'room where only the host controls the video',
    path: `/rooms/${CODE}`,
    as: gita,
    room: { playbackControl: 'HOST_ONLY', video: SAMPLE_VIDEO_URL },
    heading: "Ravi's movie night",
    ready: (page) => page.getByText('Only the host can play, pause and seek.'),
  },
]

async function open(page, screen) {
  const backend = await fakeBackend(page, {
    signedInAs: screen.as ?? null,
    rooms: screen.room ? [someoneElsesRoom(CODE, screen.room)] : [],
  })
  await page.goto(screen.path)
  await expect(page.getByRole('heading', { level: 1, name: screen.heading })).toBeVisible()
  if (screen.ready) {
    await expect(screen.ready(page)).toBeVisible()
  }
  // The transition into a room has gone: it lies over the page while it fades out
  await expect(page.getByText(/^Entering (Video|Music) Room…$/)).toHaveCount(0)
  return backend
}

/** Gita creates a room of her own, with a long name, and is in it as its host. */
async function hostARoom(page) {
  await fakeBackend(page, { signedInAs: gita })
  await page.goto('/rooms/new')
  await page.getByLabel('Room name').fill('The annual extraordinarily long-titled film marathon')
  await page.getByRole('button', { name: 'Create room' }).click()
  await expect(page.getByText('Live', { exact: true })).toBeVisible()
}

/** Nothing sticks out of the screen: the page does not scroll sideways. */
async function expectToFit(page) {
  const {
    content,
    screen: width,
    widest,
  } = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth
    // The element that reaches furthest to the right, to name the culprit when this fails
    let furthest = { right: 0, description: '' }
    for (const element of document.querySelectorAll('body *')) {
      const { right, width: w } = element.getBoundingClientRect()
      if (w > 0 && right > furthest.right) {
        furthest = {
          right,
          description: `<${element.tagName.toLowerCase()} class="${String(element.className).slice(0, 60)}">`,
        }
      }
    }
    return {
      content: document.documentElement.scrollWidth,
      screen: viewport,
      widest: `${furthest.description} reaches ${Math.round(furthest.right)}px`,
    }
  })
  expect(content, `the page is wider than the screen: ${widest}`).toBeLessThanOrEqual(width)
}

const VIEWPORTS = [
  { name: 'a small phone', width: 320, height: 568 },
  { name: 'a phone', width: 390, height: 844 },
  { name: 'a phone held sideways', width: 844, height: 390 },
  { name: 'a tablet', width: 768, height: 1024 },
  { name: 'a laptop', width: 1280, height: 800 },
  { name: 'a large screen', width: 1920, height: 1080 },
]

for (const viewport of VIEWPORTS) {
  test.describe(`on ${viewport.name} (${viewport.width}×${viewport.height})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } })

    for (const screen of SCREENS) {
      test(`${screen.name} fits the screen`, async ({ page }) => {
        await open(page, screen)

        await expectToFit(page)
      })
    }

    test('the room still fits with its dialogs open and a failed message in the chat', async ({
      page,
    }) => {
      const backend = await open(page, SCREENS.at(-2))
      backend.chatBehaves('The message could not be processed')
      await page.getByRole('textbox', { name: 'Message' }).fill(`${'long '.repeat(40)}`)
      await page.getByRole('textbox', { name: 'Message' }).press('Enter')
      await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
      await expectToFit(page)

      await page.getByRole('button', { name: 'Change video' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await expectToFit(page)
      const dialog = await page.getByRole('dialog').boundingBox()
      expect(dialog.x).toBeGreaterThanOrEqual(0)
      expect(dialog.x + dialog.width).toBeLessThanOrEqual(viewport.width)
      await page.getByRole('dialog').getByRole('button', { name: 'Upload a file' }).click()
      await expectToFit(page)
    })

    test("the host's own room fits, with the question before ending it", async ({ page }) => {
      await hostARoom(page)
      await expectToFit(page)

      await page.getByRole('button', { name: 'End watch party' }).click()
      await expect(page.getByRole('alertdialog')).toBeVisible()
      await expectToFit(page)
      const dialog = await page.getByRole('alertdialog').boundingBox()
      expect(dialog.x).toBeGreaterThanOrEqual(0)
      expect(dialog.x + dialog.width).toBeLessThanOrEqual(viewport.width)
    })
  })
}

test.describe('accessibility', () => {
  // WCAG 2.1, levels A and AA: what the automated check can verify of them
  /**
   * Waits for transitions and other animations that end (a button fading from disabled to
   * enabled, a dialog zooming in): measured halfway, colours are in between and contrast is wrong.
   * Animations that never end (an equalizer) are left alone.
   */
  const settle = (page) =>
    page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
          .map((animation) => animation.finished.catch(() => undefined)),
      ),
    )

  const scan = async (page) => {
    await settle(page)
    return (
      new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        // The videos are whatever the room chose to watch; the app has no captions to offer for them
        .disableRules(['video-caption'])
        .analyze()
    )
  }

  /** A readable summary, so a failure says what is wrong and where. */
  const problems = ({ violations, passes }) => {
    expect(passes.length, 'the check ran').toBeGreaterThan(10)
    return violations.map(
      ({ id, help, nodes }) =>
        `${id}: ${help} (${nodes.length}×) e.g. ${nodes[0].target.join(' ')} | ${nodes[0].failureSummary?.split('\n')[1]?.trim() ?? ''}`,
    )
  }

  /**
   * The check now and then crashes the tab of the Firefox build that Playwright ships (the pages
   * themselves are fine there: every other test passes in it). Markup is the same in every
   * browser, and it is checked in Chromium and WebKit.
   */
  const skipScanInFirefox = (browserName) =>
    test.skip(browserName === 'firefox', "axe crashes the tab in Playwright's Firefox")

  for (const screen of SCREENS) {
    test(`${screen.name} passes the automated check`, async ({ page, browserName }) => {
      skipScanInFirefox(browserName)
      await open(page, screen)

      expect(problems(await scan(page))).toEqual([])
    })
  }

  test('forms with their error messages pass', async ({ page, browserName }) => {
    skipScanInFirefox(browserName)
    await fakeBackend(page)
    await page.goto('/login')
    await page.getByRole('button', { name: 'Sign in' }).click() // empty: validation messages
    await expect(page.getByRole('alert').first()).toBeVisible()
    expect(problems(await scan(page))).toEqual([])

    await page.getByLabel('Email').fill(TEST_ACCOUNT.email)
    await page.getByLabel('Password', { exact: true }).fill('wrong-password')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('alert')).toContainText("email and password don't match")
    expect(problems(await scan(page))).toEqual([])
  })

  test('adding a song, with what the link is shown, passes', async ({ page, browserName }) => {
    skipScanInFirefox(browserName)
    await open(
      page,
      SCREENS.find((screen) => screen.name === 'music room with a conversation'),
    )

    await page.getByRole('button', { name: 'Add song' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Add a song' })
    await dialog
      .getByLabel('Song link')
      .fill('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT')
    await expect(dialog.getByText('Blinding Lights')).toBeVisible()
    expect(problems(await scan(page))).toEqual([])

    await dialog.getByLabel('Song link').fill('https://www.jiosaavn.com/song/tum-hi-ho/EToxUyFpcwQ')
    await expect(dialog.getByRole('link', { name: 'Open in JioSaavn' })).toBeVisible()
    expect(problems(await scan(page))).toEqual([])
  })

  test('the room with a dialog open passes', async ({ page, browserName }) => {
    skipScanInFirefox(browserName)
    await open(page, SCREENS.at(-2))

    await page.getByRole('button', { name: 'Change video' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(problems(await scan(page))).toEqual([])
    await page.getByRole('dialog').getByRole('button', { name: 'Upload a file' }).click()
    expect(problems(await scan(page))).toEqual([])
  })

  test("the host's own room, and the question before ending it, pass", async ({
    page,
    browserName,
  }) => {
    skipScanInFirefox(browserName)
    await hostARoom(page)
    expect(problems(await scan(page))).toEqual([])

    await page.getByRole('button', { name: 'End watch party' }).click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    expect(problems(await scan(page))).toEqual([])
  })

  test('the room while playing, with messages on their way and failed, passes', async ({
    page,
    browserName,
  }) => {
    skipScanInFirefox(browserName)
    needsVideoPlayback(page)
    const backend = await open(page, SCREENS.at(-2))
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
    backend.chatBehaves('The message could not be processed')
    await page.getByRole('textbox', { name: 'Message' }).fill('hello?')
    await page.getByRole('textbox', { name: 'Message' }).press('Enter')
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()

    expect(problems(await scan(page))).toEqual([])
  })

  test('the end of a watch party and a lost connection pass', async ({ page, browserName }) => {
    skipScanInFirefox(browserName)
    const backend = await open(page, SCREENS.at(-2))

    backend.hostDisconnects(CODE, 30)
    await expect(page.getByText('The host has disconnected.')).toBeVisible()
    expect(problems(await scan(page))).toEqual([])

    backend.closeRoom(CODE, 'HOST_TIMEOUT')
    await expect(page.getByRole('heading', { name: 'This watch party has ended' })).toBeVisible()
    expect(problems(await scan(page))).toEqual([])
  })

  test('the whole home page can be reached and read with the keyboard alone', async ({
    page,
    browserName,
  }) => {
    needsTabToReachLinks(browserName)
    await fakeBackend(page)
    await page.goto('/')

    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: 'Skip to content' })
    await expect(skip).toBeFocused()
    await expect(skip).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.locator('#main')).toBeFocused()
  })
})
