import { expect, test } from './support/test'
import { fakeBackend, someoneElsesRoom } from './support/fakeBackend'

// Managing a music room's queue in a real browser: the host reorders and removes songs and
// everyone's queue follows; a listener suggests songs and removes only their own.

const gita = { userId: 'guest-1', displayName: 'Gita', guest: true }
const link = (title) => `https://cdn.example.com/music/${encodeURIComponent(title)}.mp3`

// Playwright's Firefox on Windows is slow (see musicPlayer.spec.js)
const slowExpect = expect.configure({ timeout: 20_000 })
test.beforeEach(({ browserName }) => {
  test.slow(browserName === 'firefox', 'Playwright Firefox is slow on Windows')
})

const queue = (page) => page.getByRole('list', { name: 'Songs in the queue' })
const titles = (page) =>
  queue(page)
    .getByRole('listitem')
    .evaluateAll((items) =>
      items.map((item) =>
        item
          .querySelector('.font-medium')
          .textContent.replace(/^Play /, '')
          .trim(),
      ),
    )

test('the host moves and removes songs, and the queue is the same for everyone', async ({
  page,
}) => {
  const backend = await fakeBackend(page, { signedInAs: gita })
  await page.goto('/rooms/new?type=music')
  await page.getByRole('button', { name: 'Create room' }).click()
  await slowExpect(page.getByText('Live', { exact: true })).toBeVisible()
  await expect(
    page.getByText('Hosted by you. Everyone can control the music. Everyone can add songs.'),
  ).toBeVisible()
  for (const title of ['Opening', 'Middle', 'Closing']) {
    backend.someoneAddsSong('NEW234', 'Meera', link(title))
  }
  await expect.poll(() => titles(page)).toEqual(['Opening', 'Middle', 'Closing'])

  await queue(page).getByRole('button', { name: 'Move Closing up' }).click()
  await expect.poll(() => titles(page)).toEqual(['Opening', 'Closing', 'Middle'])
  // The room's queue, which everyone gets
  expect(backend.rooms.get('NEW234').music.queue.map(({ title }) => title)).toEqual([
    'Opening',
    'Closing',
    'Middle',
  ])

  await queue(page).getByRole('button', { name: 'Remove Middle' }).click()
  await expect.poll(() => titles(page)).toEqual(['Opening', 'Closing'])

  // Removing the song the room is on moves the room on to the next
  await queue(page).getByRole('button', { name: 'Remove Opening' }).click()
  await expect(
    page.getByRole('region', { name: 'Now playing' }).getByRole('heading', { name: 'Closing' }),
  ).toBeVisible()
  expect(backend.musicLog.filter((entry) => /^(move|remove)/.test(entry))).toHaveLength(3)
})

test('a listener suggests songs where only the host plays them, and removes only their own', async ({
  page,
}) => {
  const room = someoneElsesRoom('ABC234', {
    type: 'MUSIC',
    playbackControl: 'HOST_ONLY',
    queueControl: 'EVERYONE',
  })
  const backend = await fakeBackend(page, { signedInAs: gita, rooms: [room] })
  await page.goto('/music/ABC234')
  await slowExpect(page.getByText('Live', { exact: true })).toBeVisible()
  await expect(
    page.getByText('Only the host controls the music. Everyone can add songs.', { exact: false }),
  ).toBeVisible()
  backend.someoneAddsSong('ABC234', 'Ravi', link('Host pick'))

  // Gita adds a song of her own
  await page.getByRole('button', { name: 'Add song' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Add a song' })
  await dialog.getByLabel('Song link', { exact: true }).fill(link('My pick'))
  await dialog.getByRole('button', { name: /add to queue/i }).click()
  await expect(dialog).toBeHidden()
  await expect.poll(() => titles(page)).toEqual(['Host pick', 'My pick'])

  // Hers can go; the host's cannot; nobody but the host reorders
  await expect(queue(page).getByRole('button', { name: 'Remove Host pick' })).toHaveCount(0)
  await expect(queue(page).getByRole('button', { name: /^Move / })).toHaveCount(0)
  await queue(page).getByRole('button', { name: 'Remove My pick' }).click()
  await expect.poll(() => titles(page)).toEqual(['Host pick'])
})
