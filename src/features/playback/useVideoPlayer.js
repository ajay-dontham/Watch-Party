import { useEffect, useMemo, useRef, useState } from 'react'
import { createPlayer } from '@/services/video/createPlayer'
import { INITIAL_PLAYER_STATE } from '@/services/video/playerState'

/**
 * Runs a player for `source` (from resolveSource) inside the element that gets `mountRef`.
 *
 * Returns { mountRef, state, controls }: the playback state (see playerState.js) and stable
 * functions to control it. Render the component that uses this hook with `key={source.key}`,
 * so a different video starts from a clean state.
 */
export function useVideoPlayer(source) {
  const mountRef = useRef(null)
  const controllerRef = useRef(null)
  const [state, setState] = useState(INITIAL_PLAYER_STATE)

  useEffect(() => {
    const controller = createPlayer(mountRef.current, source, setState)
    controllerRef.current = controller
    return () => {
      controllerRef.current = null
      controller.destroy()
    }
    // `key` identifies the video; the object itself is recreated on every render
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
