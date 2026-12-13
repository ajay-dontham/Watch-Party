import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useSearchParams } from 'react-router'
import { FormError, SubmitButton } from '@/components/common/FormFeedback'
import { FormField } from '@/components/common/FormField'
import { AuthTabs } from '@/components/common/AuthTabs'
import { FormCard } from '@/components/common/FormCard'
import { RoomPreviewCard } from '@/components/room/RoomPreviewCard'
import { roomCodeIn, useRoomPreview } from '@/features/rooms/roomPreview'
import { useGuestSignIn } from '@/features/authentication/hooks'
import { nextPathFrom } from '@/features/authentication/redirect'
import { guestSchema } from '@/features/authentication/schemas'

export function GuestPage() {
  const [searchParams] = useSearchParams()
  const next = nextPathFrom(searchParams)
  // Coming from a room's link: that room, shown before joining it
  const preview = useRoomPreview(roomCodeIn(next))
  const guestSignIn = useGuestSignIn()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(guestSchema), defaultValues: { displayName: '' } })

  // Once signed in, the route guard (SignedOutRoute) moves on to `next`
  return (
    <FormCard
      title="What should we call you?"
      description="A name is all you need to host or join a party. No account."
      tabs={<AuthTabs current="guest" next={next} />}
      before={<RoomPreviewCard preview={preview} />}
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
