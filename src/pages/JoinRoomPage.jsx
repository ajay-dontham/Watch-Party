import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { useNavigate, useSearchParams } from 'react-router'
import { CardLink, FormCard } from '@/components/common/FormCard'
import { FormError, SubmitButton } from '@/components/common/FormFeedback'
import { FormField } from '@/components/common/FormField'
import { Button } from '@/components/ui/button'
import { ROOM_CODE_LENGTH } from '@/constants/rooms'
import { experienceOf, mismatchedRoomType } from '@/features/rooms/experiences'
import { useJoinRoom } from '@/features/rooms/hooks'
import { joinRoomSchema } from '@/features/rooms/schemas'
import { createRoomPath, roomPathFor, roomTypeFromParam } from '@/routes/paths'

function joinErrorMessage(error) {
  if (error.status === 404) {
    return "We couldn't find a room with that code. Check it, or ask the host: the room may have closed."
  }
  if (error.status === 409) {
    return 'That room is full. Ask the host to let you know when someone leaves.'
  }
  return error.message
}

/** The code is for the other kind of room: say so, and offer to open that one instead. */
function OtherTypeNotice({ expected, actual, onOpen }) {
  const wanted = experienceOf(expected).roomLabel.toLowerCase()
  const found = experienceOf(actual).roomLabel
  return (
    <FormError>
      <p>
        That code is for a {found.toLowerCase()}, not a {wanted}.
      </p>
      <Button type="button" variant="outline" size="sm" className="mt-2" onClick={onOpen}>
        Open the {found.toLowerCase()}
        <ArrowRight aria-hidden />
      </Button>
    </FormError>
  )
}

export function JoinRoomPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const joinRoom = useJoinRoom()
  // /join?type=music joins music rooms only; plain /join opens whichever kind the code is for
  const type = roomTypeFromParam(searchParams.get('type'))
  const experience = experienceOf(type)
  const otherType = mismatchedRoomType(joinRoom.error)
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
      title={experience.join}
      description="Enter the room code the host shared with you."
      footer={
        <p>
          No code? <CardLink to={createRoomPath(type)}>Create your own {experience.party}</CardLink>
        </p>
      }
    >
      <form
        noValidate
        className="space-y-5"
        onSubmit={handleSubmit(({ code }) => joinRoom.mutate({ code, type: type ?? undefined }))}
      >
        {otherType ? (
          <OtherTypeNotice
            expected={type}
            actual={otherType}
            onOpen={() => navigate(roomPathFor(otherType, joinRoom.variables.code))}
          />
        ) : (
          <FormError>{joinRoom.error && joinErrorMessage(joinRoom.error)}</FormError>
        )}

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
