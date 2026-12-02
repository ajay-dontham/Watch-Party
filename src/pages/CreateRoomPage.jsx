import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { CardLink, FormCard } from '@/components/common/FormCard'
import { FormError, SubmitButton } from '@/components/common/FormFeedback'
import { FormField } from '@/components/common/FormField'
import { PLAYBACK_CONTROL } from '@/constants/rooms'
import { useAuth } from '@/features/authentication/hooks'
import { useCreateRoom } from '@/features/rooms/hooks'
import { createRoomSchema } from '@/features/rooms/schemas'
import { PATHS } from '@/routes/paths'

const CONTROL_OPTIONS = [
  {
    value: PLAYBACK_CONTROL.everyone,
    label: 'Everyone',
    description: 'Anyone in the room can choose the video, play, pause and seek.',
  },
  {
    value: PLAYBACK_CONTROL.hostOnly,
    label: 'Only me',
    description: 'You control the video. Everyone else watches along.',
  },
]

export function CreateRoomPage() {
  const { user } = useAuth()
  const createRoom = useCreateRoom()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(createRoomSchema),
    defaultValues: {
      name: `${user.displayName}'s watch party`.slice(0, 100),
      playbackControl: PLAYBACK_CONTROL.everyone,
    },
  })

  return (
    <FormCard
      title="Create a watch party"
      description="You will be the host. The room stays open for as long as you are in it."
      footer={
        <p>
          Have a room code? <CardLink to={PATHS.joinRoom}>Join a watch party</CardLink>
        </p>
      }
    >
      <form
        noValidate
        className="space-y-6"
        onSubmit={handleSubmit((values) => createRoom.mutate(values))}
      >
        <FormError>{createRoom.error?.message}</FormError>

        <FormField
          id="name"
          label="Room name"
          autoComplete="off"
          autoFocus
          error={errors.name?.message}
          {...register('name')}
        />

        <fieldset>
          <legend className="text-sm font-medium">Who can control the video?</legend>
          <div className="mt-3 space-y-2">
            {CONTROL_OPTIONS.map(({ value, label, description }) => (
              <label
                key={value}
                className="flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
              >
                {/* Named by its title only; the explanation is read as its description */}
                <input
                  type="radio"
                  value={value}
                  aria-labelledby={`control-${value}-label`}
                  aria-describedby={`control-${value}-description`}
                  className="mt-1 size-4 accent-primary outline-none"
                  {...register('playbackControl')}
                />
                <span>
                  <span id={`control-${value}-label`} className="block text-sm font-medium">
                    {label}
                  </span>
                  <span
                    id={`control-${value}-description`}
                    className="mt-0.5 block text-sm text-muted-foreground"
                  >
                    {description}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <SubmitButton pending={createRoom.isPending} pendingLabel="Creating your room…">
          Create room
        </SubmitButton>
      </form>
    </FormCard>
  )
}
