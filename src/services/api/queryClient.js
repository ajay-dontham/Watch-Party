import { QueryClient } from '@tanstack/react-query'

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // 4xx answers are final; only retry when the server could not be reached or failed
        retry: (failureCount, error) =>
          failureCount < 2 && (error?.status === 0 || error?.status >= 500),
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  })
}

/** The app's cache of server data. */
export const queryClient = createQueryClient()
