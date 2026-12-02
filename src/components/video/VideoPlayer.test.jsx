import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useVideoPlayer } from '@/features/playback/useVideoPlayer'
import { resolveSource } from '@/services/video/sources'
import { fakePlayers, resetFakePlayers } from '@/test/fakeVideoPlayer'
import { VideoPlayer } from './VideoPlayer'

vi.mock('@/services/video/createPlayer', async () => {
  const { createFakePlayer } = await import('@/test/fakeVideoPlayer')
  return { createPlayer: createFakePlayer }
})

const FILM = resolveSource({
  type: 'DIRECT_URL',
  url: 'https://cdn.example.com/film.mp4',
  title: 'Big Buck Bunny',
})
const OTHER_FILM = resolveSource({ type: 'DIRECT_URL', url: 'https://cdn.example.com/other.mp4' })
const YOUTUBE = resolveSource({ type: 'YOUTUBE', url: 'https://youtu.be/x', videoId: 'x' })

/** The player on its own, outside a room: what the viewer does goes straight to the player. */
function LocalPlayer({ source, ...props }) {
  const { mountRef, state, controls } = useVideoPlayer(source)
  return (
    <VideoPlayer
      source={source}
      mountRef={mountRef}
      state={state}
      onPlay={controls.play}
      onPause={controls.pause}
      onSeek={controls.seek}
      onVolumeChange={controls.setVolume}
      onMutedChange={controls.setMuted}
      {...props}
    />
  )
}

function renderPlayer(source = FILM, props = {}) {
  const view = render(<LocalPlayer key={source.key} source={source} {...props} />)
  return { ...view, player: fakePlayers.at(-1), user: userEvent.setup() }
}

const region = () => screen.getByRole('region', { name: /Video player/ })
const button = (name) => screen.getByRole('button', { name })

beforeEach(() => {
  resetFakePlayers()
})

describe('starting a player', () => {
  it('starts one player for the video, inside the page', () => {
    const { player } = renderPlayer()

    expect(fakePlayers).toHaveLength(1)
    expect(player.source).toBe(FILM)
    expect(region().contains(player.mount)).toBe(true)
    expect(screen.getByRole('region', { name: 'Video player: Big Buck Bunny' })).toBeVisible()
  })

  it('says it is loading until the video can be played', () => {
    const { player } = renderPlayer()

    expect(screen.getByRole('status')).toHaveTextContent('Loading the video')
    expect(button('Play')).toBeDisabled()

    player.ready()

    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(button('Play')).toBeEnabled()
  })

  it('replaces the player when the video changes, and stops the old one', () => {
    const { player, rerender } = renderPlayer()
    player.ready()
    player.report({ currentTime: 60 })

    rerender(<LocalPlayer key={OTHER_FILM.key} source={OTHER_FILM} />)

    expect(player.destroy).toHaveBeenCalledTimes(1)
    expect(fakePlayers).toHaveLength(2)
    expect(fakePlayers[1].source).toBe(OTHER_FILM)
    // The new video starts from a clean state
    expect(button('Play')).toBeDisabled()
    expect(screen.getByRole('slider', { name: 'Seek' })).toHaveValue('0')
  })

  it('stops the player when the page is left', () => {
    const { player, unmount } = renderPlayer()

    unmount()

    expect(player.destroy).toHaveBeenCalledTimes(1)
  })
})

describe('controlling the video', () => {
  it('plays and pauses with the button', async () => {
    const { player, user } = renderPlayer()
    player.ready()

    await user.click(button('Play'))
    expect(player.play).toHaveBeenCalledTimes(1)

    await user.click(button('Pause'))
    expect(player.pause).toHaveBeenCalledTimes(1)
    expect(button('Play')).toBeVisible()
  })

  it('stays paused, without an error, when the browser refuses to play', async () => {
    const { player, user } = renderPlayer()
    player.ready()
    player.allowsPlay = false

    await user.click(button('Play'))

    expect(button('Play')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('seeks, changes the volume and mutes', async () => {
    const { player, user } = renderPlayer()
    player.ready({ duration: 120 })

    fireEvent.change(screen.getByRole('slider', { name: 'Seek' }), { target: { value: '90000' } })
    expect(player.seek).toHaveBeenCalledWith(90)
    expect(screen.getByText('1:30')).toBeVisible()

    fireEvent.change(screen.getByRole('slider', { name: 'Volume' }), { target: { value: '40' } })
    expect(player.setVolume).toHaveBeenCalledWith(0.4)

    await user.click(button('Mute'))
    expect(player.setMuted).toHaveBeenCalledWith(true)
    expect(button('Unmute')).toBeVisible()
  })

  it('says when it is buffering', () => {
    const { player } = renderPlayer()
    player.ready()

    player.report({ status: 'buffering' })

    expect(screen.getByRole('status')).toHaveTextContent('Buffering')
    expect(button('Pause')).toBeVisible()
  })
})

describe('keyboard', () => {
  it('k plays and pauses, m mutes, the arrows skip five seconds', async () => {
    const { player, user } = renderPlayer()
    player.ready()
    player.report({ currentTime: 30 })
    button('Play').focus()

    await user.keyboard('{ArrowRight}')
    expect(player.seek).toHaveBeenLastCalledWith(35)
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(player.seek).toHaveBeenLastCalledWith(25)

    await user.keyboard('m')
    expect(player.setMuted).toHaveBeenLastCalledWith(true)

    await user.keyboard('k')
    expect(player.play).toHaveBeenCalledTimes(1)
    await user.keyboard('k')
    expect(player.pause).toHaveBeenCalledTimes(1)
  })

  it('leaves the arrow keys to a slider that has focus', async () => {
    const { player, user } = renderPlayer()
    player.ready()
    screen.getByRole('slider', { name: 'Volume' }).focus()

    await user.keyboard('{ArrowLeft}')

    expect(player.seek).not.toHaveBeenCalled()
    expect(player.setVolume).toHaveBeenCalledWith(0.95) // the slider's own meaning of the key
  })

  it('leaves browser shortcuts alone', async () => {
    const { player, user } = renderPlayer()
    player.ready()
    button('Play').focus()

    await user.keyboard('{Control>}k{/Control}')

    expect(player.play).not.toHaveBeenCalled()
  })
})

describe('a video that cannot be played', () => {
  it('explains why, and offers nothing to press', () => {
    const { player } = renderPlayer()

    player.fail('This video could not be loaded.')

    expect(screen.getByRole('alert')).toHaveTextContent('This video could not be loaded.')
    expect(button('Play')).toBeDisabled()
  })
})

describe('YouTube', () => {
  it("draws nothing over YouTube's player, and puts an error below it", () => {
    const { player } = renderPlayer(YOUTUBE)
    const surface = player.mount.parentElement

    // Only the mount for YouTube's iframe: no spinner, no click target, no overlay
    expect(surface.children).toHaveLength(1)

    player.ready()
    expect(surface.children).toHaveLength(1)

    player.fail('The owner of this YouTube video does not allow it to be played on other sites.')
    expect(surface.children).toHaveLength(1)
    expect(screen.getByRole('alert')).toHaveTextContent(/does not allow it to be played/)
    expect(surface.contains(screen.getByRole('alert'))).toBe(false)
  })

  it('is controlled with the same buttons', async () => {
    const { player, user } = renderPlayer(YOUTUBE)
    player.ready()

    await user.click(button('Play'))

    expect(player.play).toHaveBeenCalledTimes(1)
  })
})

describe('a viewer who may not control playback', () => {
  it('cannot play, pause or seek, with the buttons, the picture or the keyboard', async () => {
    const { player, user } = renderPlayer(FILM, { canControl: false })
    player.ready()
    player.report({ currentTime: 30 })

    expect(button('Play')).toBeDisabled()
    expect(screen.getByRole('slider', { name: 'Seek' })).toBeDisabled()
    // No click target over the picture
    expect(player.mount.parentElement.querySelector('button')).toBeNull()

    button('Mute').focus()
    await user.keyboard('k{ArrowRight}{ArrowLeft}')

    expect(player.play).not.toHaveBeenCalled()
    expect(player.seek).not.toHaveBeenCalled()
  })

  it('still controls their own volume', async () => {
    const { player, user } = renderPlayer(FILM, { canControl: false })
    player.ready()

    fireEvent.change(screen.getByRole('slider', { name: 'Volume' }), { target: { value: '40' } })
    expect(player.setVolume).toHaveBeenCalledWith(0.4)

    await user.click(button('Mute'))
    expect(player.setMuted).toHaveBeenCalledWith(true)

    button('Unmute').focus()
    await user.keyboard('m')
    expect(player.setMuted).toHaveBeenLastCalledWith(false)
  })
})

describe('when the browser needs a click before it plays', () => {
  it('asks for it over the picture', async () => {
    const onResume = vi.fn()
    const { player, user } = renderPlayer(FILM, { blocked: true, onResume })
    player.ready()

    expect(screen.getByText(/Your browser needs a click before it starts the video/)).toBeVisible()
    await user.click(button('Join playback'))

    expect(onResume).toHaveBeenCalledTimes(1)
  })

  it("asks for it below YouTube's player, never over it", async () => {
    const onResume = vi.fn()
    const { player, user } = renderPlayer(YOUTUBE, { blocked: true, onResume })
    player.ready()
    const surface = player.mount.parentElement

    expect(surface.children).toHaveLength(1)
    expect(surface.contains(button('Join playback'))).toBe(false)
    await user.click(button('Join playback'))

    expect(onResume).toHaveBeenCalledTimes(1)
  })

  it('asks for nothing otherwise', () => {
    const { player } = renderPlayer()
    player.ready()

    expect(screen.queryByRole('button', { name: 'Join playback' })).not.toBeInTheDocument()
  })
})
