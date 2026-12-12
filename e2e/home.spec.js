import { expect, needsTabToReachLinks, test } from './support/test'
import { fakeBackend } from './support/fakeBackend'

// Visitors who are not signed in.
test.beforeEach(async ({ page }) => {
  await fakeBackend(page)
})

test.describe('home page', () => {
  test('presents the app and leads a visitor towards creating a watch party', async ({ page }) => {
    await page.goto('/')

    await expect(page).toHaveTitle('Watch Party')
    await expect(
      page.getByRole('heading', { level: 1, name: /movies and music, perfectly in sync/i }),
    ).toBeVisible()
    await expect(page.getByRole('article', { name: /watch videos together/i })).toBeVisible()
    await expect(page.getByRole('article', { name: /listen to music together/i })).toBeVisible()
    await expect(page.getByRole('region', { name: /everything a party needs/i })).toBeVisible()

    await page
      .getByRole('main')
      .getByRole('link', { name: /create a watch party/i })
      .click()

    // Creating a room needs a name first; the destination is remembered
    await expect(page).toHaveURL('/guest?next=%2Frooms%2Fnew')
    await expect(page.getByRole('heading', { level: 1, name: 'Continue as a guest' })).toBeVisible()
  })

  test('navigation links scroll to their section, also from another page', async ({ page }) => {
    await page.goto('/login')

    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Features' })
      .click()

    await expect(page).toHaveURL('/#features')
    await expect(page.getByRole('heading', { name: /everything a party needs/i })).toBeInViewport()
  })

  test('an unknown address shows the not-found page inside the normal layout', async ({ page }) => {
    await page.goto('/this/does/not/exist')

    await expect(page.getByRole('heading', { name: /couldn't find that page/i })).toBeVisible()
    await expect(page.getByRole('banner')).toBeVisible()

    await page.getByRole('main').getByRole('link', { name: 'Back to home' }).click()
    await expect(page).toHaveURL('/')
  })

  test('can be used with the keyboard alone', async ({ page, browserName }) => {
    needsTabToReachLinks(browserName)
    await page.goto('/')

    await page.keyboard.press('Tab')
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()

    await page.keyboard.press('Tab')
    await expect(page.getByRole('banner').getByRole('link', { name: 'Watch Party' })).toBeFocused()
  })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('fits the screen and navigates through the menu', async ({ page }) => {
    await page.goto('/')

    // Nothing sticks out sideways
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBe(0)

    await expect(page.getByRole('navigation', { name: 'Main', exact: true })).toBeHidden()
    await page.getByRole('button', { name: 'Open menu' }).click()
    await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible()
    await page
      .getByRole('navigation', { name: 'Main menu' })
      .getByRole('link', { name: 'Join a party' })
      .click()

    await expect(page).toHaveURL('/guest?next=%2Fjoin')
    await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeHidden()
  })

  test('the sign-in form fits the screen', async ({ page }) => {
    await page.goto('/register')
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible()

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBe(0)
    await expect(page.getByRole('button', { name: 'Create account' })).toBeInViewport()
  })
})
