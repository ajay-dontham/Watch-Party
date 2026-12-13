import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useSearchParams } from 'react-router'
import { FormError, SubmitButton } from '@/components/common/FormFeedback'
import { FormField, PasswordField } from '@/components/common/FormField'
import { AuthTabs } from '@/components/common/AuthTabs'
import { FormCard } from '@/components/common/FormCard'
import { RoomPreviewCard } from '@/components/room/RoomPreviewCard'
import { roomCodeIn, useRoomPreview } from '@/features/rooms/roomPreview'
import { useSignIn } from '@/features/authentication/hooks'
import { nextPathFrom } from '@/features/authentication/redirect'
import { loginSchema } from '@/features/authentication/schemas'

function signInErrorMessage(error) {
  // 400 means the password could not even be a valid one, which is still a wrong password
  if (error.status === 401 || error.status === 400) {
    return "That email and password don't match. Check them and try again."
  }
  return error.message
}

export function LoginPage() {
  const [searchParams] = useSearchParams()
  const next = nextPathFrom(searchParams)
  // Coming from a room's link: that room, shown before joining it
  const preview = useRoomPreview(roomCodeIn(next))
  const signIn = useSignIn()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } })

  // Once signed in, the route guard (SignedOutRoute) moves on to `next`
  return (
    <FormCard
      title="Sign in"
      description="Welcome back. Sign in to host or join a watch party."
      tabs={<AuthTabs current="login" next={next} />}
      before={<RoomPreviewCard preview={preview} />}
    >
      <form
        noValidate
        className="space-y-5"
        onSubmit={handleSubmit((values) => signIn.mutate(values))}
      >
        <FormError>{signIn.error && signInErrorMessage(signIn.error)}</FormError>

        <FormField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          autoFocus
          error={errors.email?.message}
          {...register('email')}
        />
        <PasswordField
          id="password"
          label="Password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password')}
        />

        <SubmitButton pending={signIn.isPending} pendingLabel="Signing in…">
          Sign in
        </SubmitButton>
      </form>
    </FormCard>
  )
}
