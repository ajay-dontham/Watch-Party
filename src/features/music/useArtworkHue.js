import { useEffect, useState } from 'react'

const SAMPLE_SIZE = 24

/**
 * The hue (0 to 359) that colours an image most: its pixels' hues averaged, each weighted by how
 * vivid it is (saturated, neither near black nor near white). Null for a grey image.
 */
export function dominantHue(pixels) {
  let x = 0
  let y = 0
  let weight = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i] / 255
    const g = pixels[i + 1] / 255
    const b = pixels[i + 2] / 255
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const lightness = (max + min) / 2
    const chroma = max - min
    if (chroma < 0.08) {
      continue
    }
    let hue
    if (max === r) {
      hue = ((g - b) / chroma) % 6
    } else if (max === g) {
      hue = (b - r) / chroma + 2
    } else {
      hue = (r - g) / chroma + 4
    }
    const radians = (hue * 60 * Math.PI) / 180
    const w = chroma * (1 - Math.abs(lightness - 0.5) * 1.6)
    x += Math.cos(radians) * w
    y += Math.sin(radians) * w
    weight += w
  }
  if (weight < 0.5) {
    return null
  }
  return Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360)
}

/**
 * The hue of a cover's artwork, so the room's accent matches the picture: null until known, and
 * for good when the image's host does not let pages read its pixels (no CORS header) or there is
 * no image. Callers fall back to the song's own colour then.
 */
export function useArtworkHue(url) {
  const [found, setFound] = useState({ url: null, hue: null })

  useEffect(() => {
    if (!url || typeof Image === 'undefined') {
      return undefined
    }
    let cancelled = false
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.referrerPolicy = 'no-referrer'
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = SAMPLE_SIZE
        canvas.height = SAMPLE_SIZE
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) {
          return
        }
        context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
        const hue = dominantHue(context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data)
        if (!cancelled) {
          setFound({ url, hue })
        }
      } catch {
        // The host did not allow reading the picture: the song's own colour is used
      }
    }
    image.src = url
    return () => {
      cancelled = true
    }
  }, [url])

  return found.url === url ? found.hue : null
}
