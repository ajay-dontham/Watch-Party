import { useEffect, useMemo, useRef, useState } from 'react'
import { createMusicPlayer } from '@/services/music/createMusicPlayer'
import { INITIAL_PLAYER_STATE, PLAYER_STATUS } from '@/services/video/playerState'
import { useMusicPlayerStore } from '@/stores/musicPlayerStore'

/**
 * Runs a player for a track (`source` from resolveTrackSource) inside the element that gets
 * `mountRef`, and publishes its state to useMusicPlayerStore for the rest of the room.
 * The listener's own volume (kept in the store) is applied to it, now and whenever it changes.
 *
 * Returns { mountRef, state, controls } like useVideoPlayer. Render the component that uses this
 * with `key={source.key}`: a new song gets a new player, and nothing else ever replaces it.
 */
export function useMusicPlayer(source) {
  const mountRef = useRef(null)
  const controllerRef = useRef(null)
  const [state, setState] = useState(INITIAL_PLAYER_STATE)

  useEffect(() => {
    const store = useMusicPlayerStore
    let controller = null
    const applyVolume = () => {
      const { volume, muted } = store.getState()
      controller?.setVolume(volume)
      controller?.setMuted(muted)
    }
    let loading = true
    controller = createMusicPlayer(mountRef.current, source, (next) => {
      // A player that was still loading (YouTube's) ignored the volume it was given: again, now
      if (loading && next.status !== PLAYER_STATUS.loading) {
        loading = false
        applyVolume()
      }
      setState(next)
      store.getState().setPlayer(next, source.key)
    })
    controllerRef.current = controller
    applyVolume()
    const stopFollowingVolume = store.subscribe((now, before) => {
      if (now.volume !== before.volume) {
        controller.setVolume(now.volume)
      }
      if (now.muted !== before.muted) {
        controller.setMuted(now.muted)
      }
    })

    return () => {
      stopFollowingVolume()
      controllerRef.current = null
      controller.destroy()
      store.getState().setPlayer(INITIAL_PLAYER_STATE, null)
    }
    // `key` identifies the recording; the object itself is recreated on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source.key])

  const controls = useMemo(
    () => ({
      play: () => controllerRef.current?.play() ?? Promise.resolve(false),
      pause: () => controllerRef.current?.pause(),
      seek: (seconds) => controllerRef.current?.seek(seconds),
      setVolume: (volume) => controllerRef.current?.setVolume(volume),
      setMuted: (muted) => controllerRef.current?.setMuted(muted),
      setPlaybackRate: (rate) => controllerRef.current?.setPlaybackRate(rate),
      getCurrentTime: () => controllerRef.current?.getCurrentTime() ?? 0,
    }),
    [],
  )

  return { mountRef, state, controls }
}
