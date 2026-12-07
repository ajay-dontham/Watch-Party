import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CanceledError } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { roomKeys } from '@/features/rooms/roomKeys'
import { createQueryClient } from '@/services/api/queryClient'
import { roomApi } from '@/services/api/roomApi'
import { ChooseVideo } from './ChooseVideo'

vi.mock('@/services/api/roomApi')

const CODE = 'ABC234'
const LINK = 'https://cdn.example.com/film.mp4'
const failure = (status, message = 'failed') => Object.assign(new Error(message), { status })
const playback = (source, version = 1) => ({
  source,
  playing: false,
  positionMs: 0,
  playbackRate: 1,
  version,
})
const LINK_STATE = playback({ type: 'DIRECT_URL', url: LINK })
const UPLOAD_STATE = playback({ type: 'UPLOAD', url: `/api/rooms/${CODE}/video/file/abc` })

/** A file of any claimed size, without allocating it. */
function videoFile(name = 'holiday.mp4', size = 5 * 1024 * 1024) {
  const file = new File(['video'], name, { type: 'video/mp4' })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

/** A promise the test settles itself, for requests that are still running. */
function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function renderChooser() {
  const queryClient = createQueryClient()
  queryClient.setQueryData(roomKeys.all(CODE), { code: CODE, name: 'Movie night' })
  const onChosen = vi.fn()
  const { unmount } = render(
    <QueryClientProvider client={queryClient}>
      <ChooseVideo code={CODE} onChosen={onChosen} />
    </QueryClientProvider>,
  )
  return {
    onChosen,
    unmount,
    room: () => queryClient.getQueryData(roomKeys.all(CODE)),
    // applyAccept: a file of another type can still be picked ("All files") or dropped
    user: userEvent.setup({ applyAccept: false }),
  }
}

const button = (name) => screen.getByRole('button', { name })

beforeEach(() => {
  roomApi.setVideo.mockResolvedValue(LINK_STATE)
  roomApi.uploadVideo.mockResolvedValue(UPLOAD_STATE)
})

describe('pasting a link', () => {
  it('is the way offered first', () => {
    renderChooser()

    expect(button('Paste a link')).toHaveAttribute('aria-pressed', 'true')
    expect(button('Upload a file')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByLabelText('Video link')).toBeVisible()
  })

  it("sets the room's video, for everyone", async () => {
    const { user, onChosen, room } = renderChooser()

    await user.type(screen.getByLabelText('Video link'), LINK)
    await user.type(screen.getByLabelText('Title (optional)'), 'Big Buck Bunny')
    await user.click(button('Watch this'))

    await waitFor(() => expect(onChosen).toHaveBeenCalledWith(LINK_STATE))
    expect(roomApi.setVideo).toHaveBeenCalledWith(CODE, { url: LINK, title: 'Big Buck Bunny' })
    // The room on this screen has the video without waiting for the broadcast
    expect(room().playback).toEqual(LINK_STATE)
  })

  it('sends no title when none was typed', async () => {
    const { user, onChosen } = renderChooser()

    await user.type(screen.getByLabelText('Video link'), `  ${LINK}  `)
    await user.click(button('Watch this'))

    await waitFor(() => expect(onChosen).toHaveBeenCalled())
    expect(roomApi.setVideo).toHaveBeenCalledWith(CODE, { url: LINK, title: undefined })
  })

  it.each([
    ['', 'Paste a video link'],
    ['cdn.example.com/film.mp4', 'Enter a link that starts with http:// or https://'],
  ])('does not send "%s"', async (typed, message) => {
    const { user } = renderChooser()

    if (typed) {
      await user.type(screen.getByLabelText('Video link'), typed)
    }
    await user.click(button('Watch this'))

    expect(await screen.findByText(message)).toBeVisible()
    expect(screen.getByLabelText('Video link')).toBeInvalid()
    expect(roomApi.setVideo).not.toHaveBeenCalled()
  })

  it('shows that it is working, and cannot be sent twice', async () => {
    const request = deferred()
    roomApi.setVideo.mockReturnValue(request.promise)
    const { user, onChosen } = renderChooser()

    await user.type(screen.getByLabelText('Video link'), LINK)
    await user.click(button('Watch this'))

    expect(await screen.findByRole('button', { name: 'Setting the video…' })).toBeDisabled()

    await act(async () => request.resolve(LINK_STATE))
    expect(onChosen).toHaveBeenCalledTimes(1)
  })

  it.each([
    [400, 'This YouTube link has no video id', 'This YouTube link has no video id'],
    [403, 'Forbidden', 'Only the host can choose the video in this room.'],
    [404, 'Room not found', 'This watch party has ended.'],
  ])('explains a %i from the backend', async (status, backendMessage, shown) => {
    roomApi.setVideo.mockRejectedValue(failure(status, backendMessage))
    const { user, onChosen } = renderChooser()

    await user.type(screen.getByLabelText('Video link'), LINK)
    await user.click(button('Watch this'))

    expect(await screen.findByRole('alert')).toHaveTextContent(shown)
    expect(onChosen).not.toHaveBeenCalled()
    expect(button('Watch this')).toBeEnabled() // ready for another try
  })
})

describe('uploading a file', () => {
  async function openUpload() {
    const view = renderChooser()
    await view.user.click(button('Upload a file'))
    return view
  }

  it('says what can be uploaded and what happens to the file', async () => {
    await openUpload()

    expect(screen.getByText(/MP4, M4V, MOV, WebM, MKV or OGV, up to 2 GB/)).toBeVisible()
    expect(screen.getByText(/deleted when the room closes/)).toBeVisible()
    expect(screen.getByLabelText('Video file')).toHaveAttribute(
      'accept',
      '.mp4,.m4v,.mov,.webm,.mkv,.ogv',
    )
  })

  it("uploads the file and makes it the room's video", async () => {
    const { user, onChosen, room } = await openUpload()
    const file = videoFile('holiday.mp4', 5 * 1024 * 1024)

    await user.upload(screen.getByLabelText('Video file'), file)
    expect(screen.getByText('holiday.mp4')).toBeVisible()
    expect(screen.getByText('(5.0 MB)')).toBeVisible()

    await user.click(button('Upload and watch'))

    await waitFor(() => expect(onChosen).toHaveBeenCalledWith(UPLOAD_STATE))
    expect(roomApi.uploadVideo).toHaveBeenCalledWith(
      CODE,
      file,
      expect.objectContaining({
        signal: expect.any(AbortSignal),
        onProgress: expect.any(Function),
      }),
    )
    expect(room().playback).toEqual(UPLOAD_STATE)
  })

  it('asks for a file when none was chosen', async () => {
    const { user } = await openUpload()

    await user.click(button('Upload and watch'))

    expect(screen.getByRole('alert')).toHaveTextContent('Choose a video file first.')
    expect(roomApi.uploadVideo).not.toHaveBeenCalled()
  })

  it.each([
    ['notes.txt', 1024, /^Choose a video file: MP4/],
    ['film.mp4', 0, 'That file is empty.'],
    ['film.mp4', 3 * 1024 ** 3, 'That file is too large. The limit is 2 GB.'],
  ])('refuses %s of %i bytes before uploading anything', async (name, size, message) => {
    const { user } = await openUpload()

    await user.upload(screen.getByLabelText('Video file'), videoFile(name, size))
    expect(screen.getByRole('alert')).toHaveTextContent(message)

    await user.click(button('Upload and watch'))
    expect(roomApi.uploadVideo).not.toHaveBeenCalled()
  })

  it('accepts a good file after a refused one', async () => {
    const { user, onChosen } = await openUpload()

    await user.upload(screen.getByLabelText('Video file'), videoFile('notes.txt'))
    await user.upload(screen.getByLabelText('Video file'), videoFile('film.webm'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await user.click(button('Upload and watch'))
    await waitFor(() => expect(onChosen).toHaveBeenCalled())
  })

  it('shows how far the upload is', async () => {
    const request = deferred()
    let reportProgress
    roomApi.uploadVideo.mockImplementation((code, file, { onProgress }) => {
      reportProgress = onProgress
      return request.promise
    })
    const { user, onChosen } = await openUpload()

    await user.upload(screen.getByLabelText('Video file'), videoFile())
    await user.click(button('Upload and watch'))

    const bar = await screen.findByRole('progressbar', { name: 'Upload progress' })
    expect(bar).toHaveAttribute('aria-valuenow', '0')
    expect(screen.getByLabelText('Video file')).toBeDisabled()

    act(() => reportProgress({ loaded: 42, total: 100 }))
    expect(bar).toHaveAttribute('aria-valuenow', '42')
    expect(screen.getByText('Uploading… 42%')).toBeVisible()

    act(() => reportProgress({ loaded: 100, total: 100 }))
    expect(screen.getByText('Almost done: the server is saving it…')).toBeVisible()

    await act(async () => request.resolve(UPLOAD_STATE))
    expect(onChosen).toHaveBeenCalledWith(UPLOAD_STATE)
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('can be cancelled, which is not shown as an error', async () => {
    roomApi.uploadVideo.mockImplementation(
      (code, file, { signal }) =>
        new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(new CanceledError()))
        }),
    )
    const { user, onChosen } = await openUpload()

    await user.upload(screen.getByLabelText('Video file'), videoFile())
    await user.click(button('Upload and watch'))
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))

    expect(await screen.findByRole('button', { name: 'Upload and watch' })).toBeEnabled()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(onChosen).not.toHaveBeenCalled()
  })

  it('stops uploading when the form goes away (its dialog closed, or another video was chosen)', async () => {
    let signal
    roomApi.uploadVideo.mockImplementation(
      (code, file, options) =>
        new Promise((resolve, reject) => {
          signal = options.signal
          signal.addEventListener('abort', () => reject(new CanceledError()))
        }),
    )
    const { user, unmount } = await openUpload()
    await user.upload(screen.getByLabelText('Video file'), videoFile())
    await user.click(button('Upload and watch'))
    await screen.findByRole('progressbar')

    unmount()

    expect(signal.aborted).toBe(true)
  })

  it.each([
    [413, 'Payload too large', 'That file is too large. The limit is 2 GB.'],
    [400, 'The file is not a video we can play', 'The file is not a video we can play'],
    [403, 'Forbidden', 'Only the host can choose the video in this room.'],
  ])('explains a %i from the backend', async (status, backendMessage, shown) => {
    roomApi.uploadVideo.mockRejectedValue(failure(status, backendMessage))
    const { user, onChosen } = await openUpload()

    await user.upload(screen.getByLabelText('Video file'), videoFile())
    await user.click(button('Upload and watch'))

    expect(await screen.findByRole('alert')).toHaveTextContent(shown)
    expect(onChosen).not.toHaveBeenCalled()
  })
})
