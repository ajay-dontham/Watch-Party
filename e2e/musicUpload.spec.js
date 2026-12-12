import { readFileSync } from 'node:fs'
import { expect, needsAudioPlayback, test } from './support/test'
import { fakeBackend, SAMPLE_AUDIO_FILE, someoneElsesRoom } from './support/fakeBackend'

// Uploading a song of one's own, in a real browser: the file's own tags read by the page, the
// length from the browser's decoder, chunks sent with their SHA-256, and the file played back
// exactly as it was uploaded.

const gita = { userId: 'guest-1', displayName: 'Gita', guest: true }

// Playwright's Firefox on Windows is slow here (see musicPlayer.spec.js)
const slowExpect = expect.configure({ timeout: 20_000 })
test.beforeEach(({ browserName }) => {
  test.slow(browserName === 'firefox', 'Playwright Firefox is slow on Windows')
})

/** The sample WAV with a LIST INFO chunk of tags added at its end, as tagging programs write it. */
function wavWithTags(tags) {
  const wav = readFileSync(SAMPLE_AUDIO_FILE)
  const subchunks = Object.entries(tags).map(([id, text]) => {
    const value = Buffer.from(`${text}\0`, 'latin1')
    const padded = value.length % 2 ? Buffer.concat([value, Buffer.alloc(1)]) : value
    const header = Buffer.alloc(8)
    header.write(id, 0, 'latin1')
    header.writeUInt32LE(value.length, 4)
    return Buffer.concat([header, padded])
  })
  const info = Buffer.concat([Buffer.from('INFO', 'latin1'), ...subchunks])
  const list = Buffer.alloc(8)
  list.write('LIST', 0, 'latin1')
  list.writeUInt32LE(info.length, 4)
  const file = Buffer.concat([wav, list, info])
  file.writeUInt32LE(file.length - 8, 4) // the RIFF size covers it all
  return file
}

async function openUploadForm(page) {
  const backend = await fakeBackend(page, {
    signedInAs: gita,
    rooms: [someoneElsesRoom('ABC234', { type: 'MUSIC' })],
  })
  await page.goto('/music/ABC234')
  await slowExpect(page.getByText('Live', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Add song' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Add a song' })
  await dialog.getByRole('tab', { name: 'Upload a file' }).click()
  return { backend, dialog }
}

const stage = (page) => page.getByRole('region', { name: 'Now playing' })

test('an own song is described from its tags, uploaded with checksums, and plays as it is', async ({
  page,
}) => {
  needsAudioPlayback(page) // the browser must decode the file to tell its length, and to play it
  const { backend, dialog } = await openUploadForm(page)
  const song = wavWithTags({ INAM: 'Quiet tone', IART: 'Test Band', IPRD: 'Phase Five' })

  await dialog
    .getByLabel('Audio file')
    .setInputFiles({ name: 'quiet-tone.wav', mimeType: 'audio/wav', buffer: song })

  await expect(dialog.getByText('Quiet tone', { exact: true })).toBeVisible()
  await expect(dialog.getByText('Test Band · Phase Five')).toBeVisible()
  await expect(dialog.getByText('WAV · 0.1 MB · 0:10')).toBeVisible()
  await dialog.getByRole('button', { name: 'Upload and add to queue' }).click()

  await expect(dialog).toBeHidden()
  await expect(stage(page).getByRole('heading', { name: 'Quiet tone' })).toBeVisible()
  await expect(stage(page).getByText('Uploaded file')).toBeVisible()
  await expect(stage(page).getByText('Test Band · Phase Five')).toBeVisible()

  // Every chunk arrived with the SHA-256 of its bytes, and the stored file is the uploaded one
  expect(backend.digestChecks).toEqual([true, true, true])
  const [stored] = [...backend.songFiles.values()]
  expect(Buffer.compare(stored.bytes, song)).toBe(0)

  const audio = page.locator('[data-testid="music-player"] audio')
  await expect(audio).toHaveAttribute(
    'src',
    'http://localhost:8080/api/rooms/ABC234/music/file/song-file-1',
  )
  await stage(page).getByRole('button', { name: 'Play' }).click()
  await slowExpect(stage(page).getByRole('button', { name: 'Pause' })).toBeVisible()
})

test('a file that is not audio is refused before anything is sent', async ({ page }) => {
  const { backend, dialog } = await openUploadForm(page)

  await dialog
    .getByLabel('Audio file')
    .setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })

  await expect(dialog.getByRole('alert')).toContainText('Choose an audio file')
  expect(backend.musicLog.some((entry) => entry.startsWith('upload'))).toBe(false)
})

test('cancelling an upload tells the server to forget it', async ({ page }) => {
  const { backend, dialog } = await openUploadForm(page)
  // Chunks are held on the way, so the upload is still going when it is cancelled
  let release
  const held = new Promise((resolve) => {
    release = resolve
  })
  await page.route('**/music/upload/*/chunks/*', async (route) => {
    await held
    await route.fallback()
  })

  await dialog.getByLabel('Audio file').setInputFiles({
    name: 'long.wav',
    mimeType: 'audio/wav',
    buffer: readFileSync(SAMPLE_AUDIO_FILE),
  })
  await dialog.getByRole('button', { name: 'Upload and add to queue' }).click()
  await expect(dialog.getByRole('progressbar', { name: 'Upload progress' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()

  await expect.poll(() => backend.musicLog).toContain('upload cancel')
  await expect(dialog.getByRole('button', { name: 'Upload and add to queue' })).toBeEnabled()
  release()
  expect(backend.rooms.get('ABC234').music.queue).toHaveLength(0)
})
