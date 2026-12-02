import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { INITIAL_PLAYER_STATE } from '@/services/video/playerState'
import { PlayerControls } from './PlayerControls'

function renderControls(state = {}, fullscreen = {}) {
  const handlers = {
    onPlay: vi.fn(),
    onPause: vi.fn(),
    onSeek: vi.fn(),
    onVolumeChange: vi.fn(),
    onMutedChange: vi.fn(),
  }
  const toggleFullscreen = vi.fn()
  render(
    <PlayerControls
      state={{ ...INITIAL_PLAYER_STATE, status: 'paused', duration: 120, ...state }}
      fullscreen={{
        isSupported: true,
        isFullscreen: false,
        toggle: toggleFullscreen,
        ...fullscreen,
      }}
      {...handlers}
    />,
  )
  return { ...handlers, toggleFullscreen, user: userEvent.setup() }
}

const button = (name) => screen.getByRole('button', { name })
const slider = (name) => screen.getByRole('slider', { name })

describe('play and pause', () => {
  it('offers to play a paused video', async () => {
    const { user, onPlay, onPause } = renderControls({ status: 'paused' })

    await user.click(button('Play'))

    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(onPause).not.toHaveBeenCalled()
  })

  it.each(['playing', 'buffering'])('offers to pause a video that is %s', async (status) => {
    const { user, onPause } = renderControls({ status })

    await user.click(button('Pause'))

    expect(onPause).toHaveBeenCalledTimes(1)
  })

  it('offers to play a finished video again', async () => {
    const { user, onPlay } = renderControls({ status: 'ended', currentTime: 120 })

    await user.click(button('Play again'))

    expect(onPlay).toHaveBeenCalledTimes(1)
  })
})

describe('time and seeking', () => {
  it('shows the position and the length', () => {
    renderControls({ currentTime: 75, duration: 600 })

    expect(screen.getByText('1:15')).toBeVisible()
    expect(screen.getByText(/10:00/)).toBeVisible()
  })

  it('shows hours on both when the video is an hour or longer', () => {
    renderControls({ currentTime: 75, duration: 5400 })

    expect(screen.getByText('0:01:15')).toBeVisible()
    expect(screen.getByText(/1:30:00/)).toBeVisible()
  })

  it('seeks to where the bar is moved, and describes the position in words', () => {
    const { onSeek } = renderControls({ currentTime: 75, duration: 600 })
    const seek = slider('Seek')

    // in milliseconds
    expect(seek).toHaveValue('75000')
    expect(seek).toHaveAttribute('max', '600000')
    expect(seek).toHaveAttribute('aria-valuetext', '1 minute 15 seconds of 10 minutes')

    fireEvent.change(seek, { target: { value: '300000' } })

    expect(onSeek).toHaveBeenCalledWith(300)
  })

  it('skips five seconds with the arrow keys, and jumps to either end', async () => {
    const { user, onSeek } = renderControls({ currentTime: 75.4, duration: 600 })
    slider('Seek').focus()

    await user.keyboard('{ArrowRight}')
    expect(onSeek).toHaveBeenLastCalledWith(80.4)
    await user.keyboard('{ArrowLeft}')
    expect(onSeek).toHaveBeenLastCalledWith(70.4)
    await user.keyboard('{Home}')
    expect(onSeek).toHaveBeenLastCalledWith(0)
    await user.keyboard('{End}')
    expect(onSeek).toHaveBeenLastCalledWith(600)
  })

  it('does not skip past either end', async () => {
    const { user, onSeek } = renderControls({ currentTime: 2, duration: 4 })
    slider('Seek').focus()

    await user.keyboard('{ArrowLeft}')
    expect(onSeek).toHaveBeenLastCalledWith(0)
    await user.keyboard('{ArrowRight}')
    expect(onSeek).toHaveBeenLastCalledWith(4)
  })

  it('gives the browser whole numbers, which it never rounds to a different position', () => {
    // 75.4567 s on a 0.1 s step would come back from the browser as 75.5: to React, a change
    renderControls({ currentTime: 75.4567, duration: 600.25 })

    expect(slider('Seek')).toHaveValue('75457')
    expect(slider('Seek')).toHaveAttribute('max', '600250')
    expect(slider('Seek')).not.toHaveAttribute('step')
  })

  it('cannot seek in a live stream, and says it is live', () => {
    renderControls({ status: 'playing', currentTime: 42, duration: Infinity })

    expect(screen.getByText(/Live/)).toBeVisible()
    expect(slider('Seek')).toBeDisabled()
  })
})

describe('volume', () => {
  it('mutes and unmutes', async () => {
    const { user, onMutedChange } = renderControls({ volume: 0.8, muted: false })
    await user.click(button('Mute'))
    expect(onMutedChange).toHaveBeenCalledWith(true)
  })

  it('shows a muted video as silent, and unmutes it', async () => {
    const { user, onMutedChange } = renderControls({ volume: 0.8, muted: true })

    expect(slider('Volume')).toHaveValue('0')
    await user.click(button('Unmute'))

    expect(onMutedChange).toHaveBeenCalledWith(false)
  })

  it('brings the sound back when the volume itself was turned all the way down', async () => {
    const { user, onVolumeChange } = renderControls({ volume: 0, muted: false })

    await user.click(button('Unmute'))

    expect(onVolumeChange).toHaveBeenCalledWith(0.5)
  })

  it('changes the volume with its slider', () => {
    const { onVolumeChange } = renderControls({ volume: 0.8 })
    const volume = slider('Volume')

    expect(volume).toHaveAttribute('aria-valuetext', '80 percent')
    fireEvent.change(volume, { target: { value: '30' } })

    expect(onVolumeChange).toHaveBeenCalledWith(0.3)
  })

  it('changes the volume five percent at a time with the arrow keys', async () => {
    const { user, onVolumeChange } = renderControls({ volume: 0.98 })
    slider('Volume').focus()

    await user.keyboard('{ArrowLeft}')
    expect(onVolumeChange).toHaveBeenLastCalledWith(0.93)
    await user.keyboard('{ArrowRight}')
    expect(onVolumeChange).toHaveBeenLastCalledWith(1) // never above full
  })
})

describe('full screen', () => {
  it('enters and leaves full screen', async () => {
    const { user, toggleFullscreen } = renderControls()
    await user.click(button('Full screen'))
    expect(toggleFullscreen).toHaveBeenCalledTimes(1)
  })

  it('offers the way out while in full screen', () => {
    renderControls({}, { isFullscreen: true })

    expect(button('Exit full screen')).toBeVisible()
  })

  it('has no button where the browser cannot do it (iPhone)', () => {
    renderControls({}, { isSupported: false })

    expect(screen.queryByRole('button', { name: /full screen/i })).not.toBeInTheDocument()
  })
})

describe('when the video is not ready', () => {
  it.each(['loading', 'error'])('nothing can be pressed while it is %s', (status) => {
    renderControls({ status, duration: 0 })

    expect(button('Play')).toBeDisabled()
    expect(button('Mute')).toBeDisabled()
    expect(slider('Seek')).toBeDisabled()
    expect(slider('Volume')).toBeDisabled()
  })
})
