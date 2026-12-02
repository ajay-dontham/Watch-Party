import { QueryClientProvider } from '@tanstack/react-query'
import { useEffect } from 'react'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { restoreSession } from '@/features/authentication/session'
import { preloadPages } from '@/routes/pages'
import { routes } from '@/routes/routes'
import { queryClient } from '@/services/api/queryClient'

const router = createBrowserRouter(routes)

function App() {
  // Ask the backend once whether this browser is already signed in (HttpOnly session cookie).
  // Pages that depend on the answer show a spinner until it arrives.
  useEffect(() => {
    restoreSession()
  }, [])

  // The other pages are downloaded on demand. Fetch them now that the first one is on screen
  // and the browser is idle, so that going to them later does not wait for a download.
  useEffect(() => {
    if (window.requestIdleCallback) {
      const handle = window.requestIdleCallback(preloadPages, { timeout: 5_000 })
      return () => window.cancelIdleCallback(handle)
    }
    const timer = setTimeout(preloadPages, 2_000) // Safari
    return () => clearTimeout(timer)
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

export default App
