import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { CanceledError } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readAudioMetadata } from '@/features/music/audioMetadata'
import { musicApi } from '@/services/api/musicApi'
import { roomApi } from '@/services/api/roomApi'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'
import { stubMediaMethods } from '@/test/fakeMediaElement'
import { fakeRoomSockets, resetFakeRoomSockets } from '@/test/fakeRoomSocket'
import { GUEST, MEMBER, renderApp } from '@/test/renderApp'

// Uploading a song of one's own to a music room: what the form shows, checks and sends.

vi.mock('@/services/api/roomApi')
vi.mock('@/services/api/musicApi')
vi.mock('@/features/music/audioMetadata')
vi.mock('@/services/websocket/roomSocket', async (original) => {
  const { createFakeRoomSocket } = await import('@/test/fakeRoomSocket')
  return { ...(await original()), createRoomSocket: createFakeRoomSocket }
})

const TAGS = {
  title: 'Strobe',
  artist: 'deadmau5',
  album: 'For Lack of a Better Name',
  durationMs: 637_000,
  playableHere: true,
}

const uploadedMusic = () => ({
  queue: [
    {
      id: 'song-1',
      title: 'Strobe',
      artist: 'deadmau5',
      album: 'For Lack of a Better Name',
      durationMs: 637_000,
      source: { provider: 'UPLOAD', url: '/api/rooms/ABC234/music/file/song-1' },
      addedBy: GUEST.id,
      addedByName: GUEST.displayName,
      addedAt: '2026-12-09T10:00:00Z',
    },
  ],
  currentTrackId: 'song-1',
  playing: false,
  positionMs: 0,
  playbackRate: 1,
  playbackVersion: 1,
  queueVersion: 1,
})

function room() {
  return {
    code: 'ABC234',
    name: 'Sunday chill',
    type: 'MUSIC',
    hostId: MEMBER.id,
    hostName: MEMBER.displayName,
    createdAt: '2026-12-01T10:00:00Z',
    playbackControl: 'EVERYONE',
    maxParticipants: 4,
    participants: [MEMBER, GUEST].map(({ id, displayName, guest }) => ({
      id,
      displayName,
      guest,
      joinedAt: '2026-12-01T10:00:00Z',
    })),
    music: {
      ...uploadedMusic(),
      queue: [],
      currentTrackId: null,
      playbackVersion: 0,
      queueVersion: 0,
    },
    serverTime: Date.now(),
  }
}

/** An upload the test finishes (or fails) when it wants to. */
function controlledUpload() {
  const control = {}
  musicApi.uploadSong.mockImplementation(
    (code, file, { details, signal, onProgress }) =>
      new Promise((resolve, reject) => {
        Object.assign(control, { code, file, details, signal, onProgress, resolve, reject })
        signal.addEventListener('abort', () => reject(new CanceledError()), { once: true })
      }),
  )
  return control
}

const flac = () => new File([new Uint8Array(1024 * 1024)], 'Strobe.flac', { type: 'audio/flac' })

beforeEach(() => {
  resetFakeRoomSockets()
  stubMediaMethods()
  useMusicPlayerStore.getState().reset()
  roomApi.join.mockImplementation(async () => room())
  roomApi.get.mockImplementation(async () => room())
  readAudioMetadata.mockResolvedValue(TAGS)
})

async function openUploadForm() {
  const view = renderApp('/music/ABC234', { as: GUEST })
  await screen.findByRole('heading', { level: 1, name: 'Sunday chill' })
  await waitFor(() => expect(fakeRoomSockets.at(-1)?.connect).toHaveBeenCalled())
  act(() => fakeRoomSockets.at(-1).open())
  await view.user.click(screen.getAllByRole('button', { name: 'Add song' })[0])
  const dialog = within(await screen.findByRole('dialog', { name: 'Add a song' }))
  await view.user.click(dialog.getByRole('tab', { name: 'Upload a file' }))
  return { ...view, dialog }
}

const choose = (dialog, file) =>
  fireEvent.change(dialog.getByLabelText('Audio file'), { target: { files: [file] } })

describe('uploading a song', () => {
  it('describes the chosen song, uploads it with what was read, and the room gets it', async () => {
    const upload = controlledUpload()
    const { user, dialog } = await openUploadForm()

    choose(dialog, flac())

    expect(await dialog.findByText('Strobe')).toBeVisible()
    expect(dialog.getByText('deadmau5 · For Lack of a Better Name')).toBeVisible()
    expect(dialog.getByText('FLAC · 1.0 MB · 10:37')).toBeVisible()

    await user.click(dialog.getByRole('button', { name: 'Upload and add to queue' }))
    expect(upload.details).toEqual({
      title: 'Strobe',
      artist: 'deadmau5',
      album: 'For Lack of a Better Name',
      durationMs: 637_000,
    })
    expect(upload.file.name).toBe('Strobe.flac')

    act(() => upload.onProgress({ loaded: 512 * 1024, total: 1024 * 1024 }))
    expect(dialog.getByRole('progressbar', { name: 'Upload progress' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    )
    expect(dialog.getByText('Uploading… 50%')).toBeVisible()

    await act(async () => upload.resolve(uploadedMusic()))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const stage = within(screen.getByRole('region', { name: 'Now playing' }))
    expect(stage.getByRole('heading', { name: 'Strobe' })).toBeVisible()
    expect(stage.getByText('Uploaded file')).toBeVisible()
  })

  it('refuses a file that is not audio, or is too large, before sending anything', async () => {
    controlledUpload()
    const { dialog } = await openUploadForm()

    choose(dialog, new File([new Uint8Array(10)], 'film.mp4'))
    expect(dialog.getByRole('alert')).toHaveTextContent(
      'Choose an audio file: MP3, M4A, AAC, WAV, FLAC, OGG or Opus.',
    )

    const huge = flac()
    Object.defineProperty(huge, 'size', { value: 600 * 1024 * 1024 })
    choose(dialog, huge)
    expect(dialog.getByRole('alert')).toHaveTextContent(
      'That file is too large. The limit is 500 MB.',
    )

    expect(readAudioMetadata).not.toHaveBeenCalled()
    expect(musicApi.uploadSong).not.toHaveBeenCalled()
  })

  it('warns when this browser cannot play the file, and uploads it anyway', async () => {
    readAudioMetadata.mockResolvedValue({ playableHere: false, durationMs: null })
    const upload = controlledUpload()
    const { user, dialog } = await openUploadForm()

    choose(dialog, new File([new Uint8Array(10)], 'Night drive.opus'))

    expect(await dialog.findByText(/This browser cannot play this file/)).toBeVisible()
    expect(dialog.getByText('Night drive')).toBeVisible() // no tags: the file's name
    await user.click(dialog.getByRole('button', { name: 'Upload and add to queue' }))
    expect(upload.file.name).toBe('Night drive.opus')
  })

  it('explains a failed upload, and tries again', async () => {
    const upload = controlledUpload()
    const { user, dialog } = await openUploadForm()
    choose(dialog, flac())
    await dialog.findByText('Strobe')
    await user.click(dialog.getByRole('button', { name: 'Upload and add to queue' }))

    await act(async () => upload.reject(Object.assign(new Error('too big'), { status: 413 })))

    expect(await dialog.findByRole('alert')).toHaveTextContent(
      'That file is too large. The limit is 500 MB.',
    )
    await user.click(dialog.getByRole('button', { name: 'Try again' }))
    expect(musicApi.uploadSong).toHaveBeenCalledTimes(2)
  })

  it('cancels quietly, and is never sent twice at once', async () => {
    const upload = controlledUpload()
    const { user, dialog } = await openUploadForm()
    choose(dialog, flac())
    await dialog.findByText('Strobe')

    const send = dialog.getByRole('button', { name: 'Upload and add to queue' })
    await user.click(send)
    await user.click(dialog.getByRole('button', { name: 'Uploading…' }))
    expect(musicApi.uploadSong).toHaveBeenCalledTimes(1)

    await user.click(dialog.getByRole('button', { name: 'Cancel' }))

    expect(upload.signal.aborted).toBe(true)
    await waitFor(() =>
      expect(dialog.getByRole('button', { name: 'Upload and add to queue' })).toBeEnabled(),
    )
    expect(dialog.queryByRole('alert')).toBeNull() // a cancelled upload is not a failure
  })

  it('keeps uploading when the dialog is asked to close or the other way is shown', async () => {
    const upload = controlledUpload()
    const { user, dialog } = await openUploadForm()
    choose(dialog, flac())
    await dialog.findByText('Strobe')
    await user.click(dialog.getByRole('button', { name: 'Upload and add to queue' }))

    // Escape, and a look at the other way to add a song: neither cancels the upload under way
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeVisible()
    expect(dialog.getByText('Uploading. To close this, cancel the upload first.')).toBeVisible()
    await user.click(dialog.getByRole('tab', { name: 'Paste a link' }))
    await user.click(dialog.getByRole('tab', { name: 'Upload a file' }))

    expect(upload.signal.aborted).toBe(false)
    expect(dialog.getByRole('button', { name: 'Cancel' })).toBeVisible()
  })

  it('stops the upload when it is cancelled, and then the dialog closes as usual', async () => {
    const upload = controlledUpload()
    const { user, dialog } = await openUploadForm()
    choose(dialog, flac())
    await dialog.findByText('Strobe')
    await user.click(dialog.getByRole('button', { name: 'Upload and add to queue' }))

    await user.click(dialog.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(upload.signal.aborted).toBe(true))
    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})
