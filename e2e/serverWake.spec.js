import { expect, test } from './support/test'
import { fakeBackend, TEST_ACCOUNT } from './support/fakeBackend'

// Hosts such as Render's free plan put a backend nobody used for a while to sleep, and start it
// again on the next request. The page must wait for it instead of saying it cannot be reached.

test.describe('a backend that is asleep', () => {
  // The health checks the asleep backend does not answer: Firefox reports each one in the console
  test.use({ expectedErrors: [/CORS request did not succeed/i] })

  test('is waited for, with a note saying so, and then signing in works', async ({ page }) => {
    // Four checks go unanswered (about 8 seconds): the note is on screen for a while
    const backend = await fakeBackend(page, { asleepFor: 4 })
    await page.goto('/login')

    const notice = page.getByText('Connecting to the server')
    await expect(notice).toBeVisible()
    await expect(page.getByText('can take a minute or two')).toBeVisible()

    // Once it answers, the page carries on: the sign-in form, and no error
    await expect(page.getByLabel('Email')).toBeVisible({ timeout: 20_000 })
    await expect(notice).toBeHidden()
    expect(backend.healthChecks()).toBe(5)
    // Asked once whether this browser is signed in: nothing was sent before the server was up
    expect(backend.requests).toEqual(['/api/auth/refresh'])

    await page.getByLabel('Email').fill(TEST_ACCOUNT.email)
    await page.getByLabel('Password', { exact: true }).fill(TEST_ACCOUNT.password)
    await page.getByRole('button', { name: 'Sign in' }).click()

    await expect(page.getByRole('banner').getByText('Asha')).toBeVisible()
    await expect(page.getByText("Can't reach the server")).toBeHidden()
    // Heard from it a moment ago: no second check before signing in
    expect(backend.healthChecks()).toBe(5)
  })

  test('an awake backend is checked once, and nothing is said', async ({ page }) => {
    const backend = await fakeBackend(page)
    await page.goto('/login')

    await expect(page.getByLabel('Email')).toBeVisible()
    expect(backend.healthChecks()).toBe(1)
    await expect(page.getByText('Connecting to the server')).toBeHidden()
  })
})
