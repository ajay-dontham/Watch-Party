import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useSearchParams } from 'react-router'
import { FormError, SubmitButton } from '@/components/common/FormFeedback'
import { FormField, PasswordField } from '@/components/common/FormField'
import { CardLink, FormCard } from '@/components/common/FormCard'
import { useSignUp } from '@/features/authentication/hooks'
import { nextPathFrom, withNext } from '@/features/authentication/redirect'
import { registerSchema } from '@/features/authentication/schemas'
import { PATHS } from '@/routes/paths'

const EMAIL_TAKEN = 409

export function RegisterPage() {
  const [searchParams] = useSearchParams()
  const next = nextPathFrom(searchParams)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { displayName: '', email: '', password: '' },
  })
  const signUp = useSignUp({
    onError: (error) => {
      if (error.status === EMAIL_TAKEN) {
        setError(
          'email',
          { message: 'An account with this email already exists. Sign in instead.' },
          { shouldFocus: true },
        )
      }
    },
  })

  // Once signed in, the route guard (SignedOutRoute) moves on to `next`
  return (
    <FormCard
      title="Create your account"
      description="An account keeps your name and identity the same every time you watch."
      footer={
        <>
          <p>
            Already have an account? <CardLink to={withNext(PATHS.login, next)}>Sign in</CardLink>
          </p>
          <p>
            Just want to watch?{' '}
            <CardLink to={withNext(PATHS.guest, next)}>Continue as a guest</CardLink>
          </p>
        </>
      }
    >
      <form
        noValidate
        className="space-y-5"
        onSubmit={handleSubmit((values) => signUp.mutate(values))}
      >
        <FormError>
          {signUp.error && signUp.error.status !== EMAIL_TAKEN && signUp.error.message}
        </FormError>

        <FormField
          id="displayName"
          label="Name"
          autoComplete="nickname"
          autoFocus
          hint="This is how friends see you in a room."
          error={errors.displayName?.message}
          {...register('displayName')}
        />
        <FormField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <PasswordField
          id="password"
          label="Password"
          autoComplete="new-password"
          hint="At least 8 characters."
          error={errors.password?.message}
          {...register('password')}
        />

        <SubmitButton pending={signUp.isPending} pendingLabel="Creating your account…">
          Create account
        </SubmitButton>
      </form>
    </FormCard>
  )
}
