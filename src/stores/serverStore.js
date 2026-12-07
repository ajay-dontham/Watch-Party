import { create } from 'zustand'

/**
 * Whether requests are waiting for the backend to wake up, long enough that the page should say
 * so (see services/api/serverWake.js). Set by the API client; shown by ServerWakeNotice.
 */
export const useServerStore = create(() => ({ waking: false }))
