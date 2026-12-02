import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useSearchParams } from 'react-router'
import { CardLink, FormCard } from '@/components/common/FormCard'
import { FormError, SubmitButton } from '@/components/common/FormFeedback'
import { FormField } from '@/components/common/FormField'
import { ROOM_CODE_LENGTH } from '@/constants/rooms'
import { useJoinRoom } from '@/features/rooms/hooks'
import { joinRoomSchema } from '@/features/rooms/schemas'
import { PATHS } from '@/routes/paths'

function joinErrorMessage(error) {
  if (error.status === 404) {
    return "We couldn't find a room with that code. Check it, or ask the host: the room may have closed."
  }
  if (error.status === 409) {
    return 'That room is full. Ask the host to let you know when someone leaves.'
  }
  return error.message
}

export function JoinRoomPage() {
  const [searchParams] = useSearchParams()
  const joinRoom = useJoinRoom()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(joinRoomSchema),
    // A link like /join?code=7A4GLQ arrives with the code filled in
    defaultValues: { code: searchParams.get('code') ?? '' },
  })

  return (
    <FormCard
      title="Join a watch party"
      description="Enter the room code the host shared with you."
      footer={
        <p>
          No code? <CardLink to={PATHS.createRoom}>Create your own watch party</CardLink>
        </p>
      }
    >
      <form
        noValidate
        className="space-y-5"
        onSubmit={handleSubmit(({ code }) => joinRoom.mutate(code))}
      >
        <FormError>{joinRoom.error && joinErrorMessage(joinRoom.error)}</FormError>

        <FormField
          id="code"
          label="Room code"
          className="font-mono text-xl tracking-[0.3em] uppercase placeholder:tracking-[0.3em]"
          placeholder={'•'.repeat(ROOM_CODE_LENGTH)}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          hint={`${ROOM_CODE_LENGTH} letters and numbers, for example 7A4GLQ.`}
          error={errors.code?.message}
          {...register('code')}
        />

        <SubmitButton pending={joinRoom.isPending} pendingLabel="Joining…">
          Join room
        </SubmitButton>
      </form>
    </FormCard>
  )
}
