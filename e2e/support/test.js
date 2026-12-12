import { test as base, expect } from '@playwright/test'

// Every browser test uses this `test`: on top of what the test checks itself, it fails when the
// page throws an error nobody caught, or logs an error that is not expected.

// What a healthy page logs anyway:
const ALWAYS_EXPECTED = [
  // the browser's own note about an HTTP answer such as 401 or 404, which the app handles
  /Failed to load resource/i,
  // ...and about a connection the test cut on purpose
  /WebSocket/i,
  /ERR_INTERNET_DISCONNECTED|NetworkError|net::ERR_/i,
  // WebKit's wording for a request that was cut off because the page was left or reloaded
  /due to access control checks/i,
]

export const test = base.extend({
  /** Further messages (regular expressions) this test expects the page to log as errors. */
  expectedErrors: [[], { option: true }],

  page: async ({ page, expectedErrors }, runTest) => {
    const expected = [...ALWAYS_EXPECTED, ...expectedErrors]
    const problems = []
    const note = (kind, text) => {
      if (!expected.some((pattern) => pattern.test(text))) {
        problems.push(`${kind}: ${text}`)
      }
    }
    page.on('pageerror', (error) => note('uncaught error', error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') {
        note('console.error', message.text())
      }
    })

    await runTest(page)

    expect(problems, 'the page reported errors').toEqual([])
  },
})

export { expect }

/**
 * Skips the running test where the browser cannot play the sample video: the WebKit that
 * Playwright ships for Windows has no decoder for it (Safari itself does). Call it from a test,
 * or from a helper a test calls, before anything that needs the video to really play.
 */
export function needsVideoPlayback(page) {
  const browser = page.context().browser().browserType().name()
  test.skip(
    browser === 'webkit' && process.platform === 'win32',
    "Playwright's WebKit for Windows cannot play the sample video",
  )
}

/**
 * The same for sound: Playwright's WebKit for Windows refuses the sample WAV too (media error 4,
 * measured on 8 December 2026), although it says it can play audio/wav.
 */
export function needsAudioPlayback(page) {
  const browser = page.context().browser().browserType().name()
  test.skip(
    browser === 'webkit' && process.platform === 'win32',
    "Playwright's WebKit for Windows cannot play the sample song",
  )
}

/**
 * Skips the running test in WebKit when it walks through links with the Tab key. Safari's Tab
 * stops only at form fields unless the visitor changes a system setting, so where Tab lands
 * there says nothing about the page.
 */
export function needsTabToReachLinks(browserName) {
  test.skip(browserName === 'webkit', 'Tab does not stop at links in WebKit by default')
}
