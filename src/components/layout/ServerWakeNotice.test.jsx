import { act, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useServerStore } from '@/stores/serverStore'
import { renderApp } from '@/test/renderApp'

describe('ServerWakeNotice', () => {
  it('says why nothing happens while the server wakes up', () => {
    renderApp('/')
    expect(screen.queryByText(/Connecting to the server/)).not.toBeInTheDocument()

    act(() => useServerStore.setState({ waking: true }))
    expect(screen.getByText(/Connecting to the server/)).toBeVisible()
    expect(screen.getByText(/can take a minute or two/)).toBeVisible()

    act(() => useServerStore.setState({ waking: false }))
    expect(screen.queryByText(/Connecting to the server/)).not.toBeInTheDocument()
  })
})
