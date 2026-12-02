import { expect, test } from './support/test'
import { fakeBackend, TEST_ACCOUNT } from './support/fakeBackend'

const header = (page) => page.getByRole('banner')

test.describe('guests', () => {
  test('are asked for a name when opening a signed-in page, then land on it', async ({ page }) => {
    await fakeBackend(page)
    await page.goto('/rooms/new')

    await expect(page).toHaveURL('/guest?next=%2Frooms%2Fnew')
    await page.getByLabel('Your name').fill('Gita')
    await page.getByRole('button', { name: 'Continue' }).click()

    await expect(page).toHaveURL('/rooms/new')
    await expect(
      page.getByRole('heading', { level: 1, name: 'Create a watch party' }),
    ).toBeVisible()
    await expect(header(page).getByText('Gita')).toBeVisible()
    await expect(header(page).getByText('Guest')).toBeVisible()
  })

  test('stay signed in after reloading the page', async ({ page }) => {
    await fakeBackend(page)
    await page.goto('/guest')
    await page.getByLabel('Your name').fill('Gita')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(header(page).getByText('Gita')).toBeVisible()

    await page.goto('/rooms/new')

    await expect(page).toHaveURL('/rooms/new')
    await expect(header(page).getByText('Gita')).toBeVisible()
  })
})

test.describe('accounts', () => {
  test('sign in after a wrong password, and the token stays out of the URL and browser storage', async ({
    page,
  }) => {
    await fakeBackend(page)
    await page.goto('/login?next=/join')

    await page.getByLabel('Email').fill(TEST_ACCOUNT.email)
    await page.getByLabel('Password', { exact: true }).fill('wrong-password')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('alert')).toContainText("email and password don't match")

    await page.getByLabel('Password', { exact: true }).fill(TEST_ACCOUNT.password)
    await page.getByRole('button', { name: 'Sign in' }).click()

    await expect(page).toHaveURL('/join')
    await expect(header(page).getByText('Asha')).toBeVisible()

    expect(page.url()).not.toContain('token')
    const stored = await page.evaluate(() =>
      JSON.stringify({ ...window.localStorage, ...window.sessionStorage }),
    )
    expect(stored).not.toContain('fake-access-token')
  })

  test('can be created from the home page', async ({ page }) => {
    await fakeBackend(page)
    await page.goto('/')
    await header(page).getByRole('link', { name: 'Create account' }).click()

    await page.getByLabel('Name').fill('Ravi')
    await page.getByLabel('Email').fill('ravi@example.com')
    await page.getByLabel('Password', { exact: true }).fill('another-secret')
    await page.getByRole('button', { name: 'Create account' }).click()

    await expect(page).toHaveURL('/')
    await expect(header(page).getByText('Ravi')).toBeVisible()
    await expect(header(page).getByText('Signed in')).toBeVisible()
  })

  test('show what is wrong with the form before anything is sent', async ({ page }) => {
    const { requests } = await fakeBackend(page)
    await page.goto('/register')
    // The session check on load is the only call so far
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible()
    const callsBefore = requests.length

    await page.getByLabel('Email').fill('not-an-email')
    await page.getByLabel('Password', { exact: true }).fill('short')
    await page.getByRole('button', { name: 'Create account' }).click()

    await expect(page.getByText('Enter a name')).toBeVisible()
    await expect(page.getByText('Enter a valid email address')).toBeVisible()
    await expect(page.getByText('Use at least 8 characters')).toBeVisible()
    expect(requests.length).toBe(callsBefore)
  })
})

test.describe('an existing session', () => {
  const asha = { userId: 'user-1', displayName: 'Asha', email: 'asha@example.com', guest: false }

  test('is restored when the app opens, and signing out ends it', async ({ page }) => {
    await fakeBackend(page, { signedInAs: asha })
    await page.goto('/rooms/new')

    await expect(page).toHaveURL('/rooms/new')
    await expect(header(page).getByText('Asha')).toBeVisible()

    await header(page).getByRole('button', { name: 'Sign out' }).click()

    await expect(page).toHaveURL('/')
    await expect(header(page).getByRole('link', { name: 'Sign in' })).toBeVisible()

    // The session is really gone: the signed-in page asks for a name again
    await page.goto('/rooms/new')
    await expect(page).toHaveURL('/guest?next=%2Frooms%2Fnew')
  })

  test('signing out in one tab signs out the other', async ({ context }) => {
    const first = await context.newPage()
    const second = await context.newPage()
    await fakeBackend(context, { signedInAs: asha })
    await first.goto('/')
    await second.goto('/')
    await expect(header(second).getByText('Asha')).toBeVisible()

    await header(first).getByRole('button', { name: 'Sign out' }).click()

    await expect(header(second).getByRole('link', { name: 'Sign in' })).toBeVisible()
  })
})
