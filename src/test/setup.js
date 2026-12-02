// Runs before every Vitest test file.
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// jsdom has no layout, so it cannot scroll; the router scrolls on every navigation
window.scrollTo = vi.fn()
Element.prototype.scrollIntoView = vi.fn()

// Unmount whatever a test rendered, so tests cannot affect each other
afterEach(() => {
  cleanup()
})
