import { useMutation } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'
import { signIn, signInAsGuest, signOut, signUp } from '@/features/authentication/session'
import { AUTH_STATUS, useAuthStore } from '@/stores/authStore'

/** Who is signed in: { status, user, isSignedIn, isRestoring }. Never exposes the access token. */
export function useAuth() {
  return useAuthStore(
    useShallow(({ status, user }) => ({
      status,
      user,
      isSignedIn: status === AUTH_STATUS.signedIn,
      isRestoring: status === AUTH_STATUS.restoring,
    })),
  )
}

// Each returns a TanStack mutation: call `mutate(values)`, read `isPending` and `error`.

export function useSignIn(options) {
  return useMutation({ mutationFn: (credentials) => signIn(credentials), ...options })
}

export function useSignUp(options) {
  return useMutation({ mutationFn: (details) => signUp(details), ...options })
}

export function useGuestSignIn(options) {
  return useMutation({ mutationFn: (details) => signInAsGuest(details), ...options })
}

export function useSignOut(options) {
  return useMutation({ mutationFn: () => signOut(), ...options })
}
