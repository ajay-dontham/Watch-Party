// Runs before every Vitest test file.
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { serverWake } from '@/services/api/client'
import { useServerStore } from '@/stores/serverStore'

// jsdom has no layout, so it cannot scroll; the router scrolls on every navigation
window.scrollTo = vi.fn()
Element.prototype.scrollIntoView = vi.fn()

// The backend in tests is awake: requests go straight out, with no health check before them.
// Tests about a sleeping backend say so themselves (serverWake.test.js, client.test.js).
beforeEach(() => {
  localStorage.clear() // nothing a test saved (such as when the server last answered) reaches the next
  serverWake.heard()
  useServerStore.setState({ waking: false })
})

// Unmount whatever a test rendered, so tests cannot affect each other
afterEach(() => {
  cleanup()
})
