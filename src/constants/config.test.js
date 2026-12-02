import { describe, expect, it } from 'vitest'
import { API_BASE_URL, WS_URL, webSocketUrl } from './config'

describe('config', () => {
  it('reads the backend URL from the environment', () => {
    expect(API_BASE_URL).toBe('http://localhost:8080')
    expect(WS_URL).toBe('ws://localhost:8080/ws')
  })

  it('derives the WebSocket URL from the REST URL', () => {
    expect(webSocketUrl('http://localhost:8080')).toBe('ws://localhost:8080/ws')
    expect(webSocketUrl('https://api.example.com')).toBe('wss://api.example.com/ws')
    expect(webSocketUrl('https://example.com/backend/')).toBe('wss://example.com/backend/ws')
  })
})
