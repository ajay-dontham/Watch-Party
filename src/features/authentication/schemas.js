import { z } from 'zod'

// These mirror the backend's validation (RegisterRequest, LoginRequest, GuestLoginRequest),
// so people see a specific message before a request is even sent.

const displayName = z.string().trim().min(1, 'Enter a name').max(100, 'Use 100 characters or fewer')

const email = z
  .string()
  .trim()
  .min(1, 'Enter your email')
  .max(320, 'That email is too long')
  .pipe(z.email('Enter a valid email address'))

export const loginSchema = z.object({
  email,
  // No length rule here: a wrong password should just be "invalid email or password"
  password: z.string().min(1, 'Enter your password'),
})

export const registerSchema = z.object({
  displayName,
  email,
  password: z.string().min(8, 'Use at least 8 characters').max(72, 'Use 72 characters or fewer'),
})

export const guestSchema = z.object({ displayName })
