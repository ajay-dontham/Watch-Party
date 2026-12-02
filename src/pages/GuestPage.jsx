import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useSearchParams } from 'react-router'
import { FormError, SubmitButton } from '@/components/common/FormFeedback'
import { FormField } from '@/components/common/FormField'
import { CardLink, FormCard } from '@/components/common/FormCard'
import { useGuestSignIn } from '@/features/authentication/hooks'
import { nextPathFrom, withNext } from '@/features/authentication/redirect'
import { guestSchema } from '@/features/authentication/schemas'
import { PATHS } from '@/routes/paths'

export function GuestPage() {
  const [searchParams] = useSearchParams()
  const next = nextPathFrom(searchParams)
  const guestSignIn = useGuestSignIn()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(guestSchema), defaultValues: { displayName: '' } })

  // Once signed in, the route guard (SignedOutRoute) moves on to `next`
  return (
    <FormCard
      title="Continue as a guest"
      description="No account needed. Pick a name and you can host or join a watch party."
      footer={
        <p>
          Have an account? <CardLink to={withNext(PATHS.login, next)}>Sign in</CardLink> or{' '}
          <CardLink to={withNext(PATHS.register, next)}>create one</CardLink>
        </p>
      }
    >
      <form
        noValidate
        className="space-y-5"
        onSubmit={handleSubmit((values) => guestSignIn.mutate(values))}
      >
        <FormError>{guestSignIn.error?.message}</FormError>

        <FormField
          id="displayName"
          label="Your name"
          autoComplete="nickname"
          autoFocus
          hint="This is how friends see you in a room."
          error={errors.displayName?.message}
          {...register('displayName')}
        />

        <SubmitButton pending={guestSignIn.isPending} pendingLabel="Getting you in…">
          Continue
        </SubmitButton>
      </form>
    </FormCard>
  )
}
