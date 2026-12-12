import { zodResolver } from '@hookform/resolvers/zod'
import { Clapperboard, Music } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { useSearchParams } from 'react-router'
import { CardLink, FormCard } from '@/components/common/FormCard'
import { FormError, SubmitButton } from '@/components/common/FormFeedback'
import { FormField } from '@/components/common/FormField'
import { PLAYBACK_CONTROL, ROOM_TYPE } from '@/constants/rooms'
import { useAuth } from '@/features/authentication/hooks'
import { experienceOf } from '@/features/rooms/experiences'
import { useCreateRoom } from '@/features/rooms/hooks'
import { createRoomSchema } from '@/features/rooms/schemas'
import { joinRoomPath, roomTypeFromParam } from '@/routes/paths'

const TYPE_OPTIONS = [
  {
    value: ROOM_TYPE.video,
    Icon: Clapperboard,
    description: 'Watch videos together: a link, YouTube or your own file.',
  },
  {
    value: ROOM_TYPE.music,
    Icon: Music,
    description: 'Listen to songs together, in sync.',
  },
]

function controlOptions(type) {
  const music = type === ROOM_TYPE.music
  return [
    {
      value: PLAYBACK_CONTROL.everyone,
      label: 'Everyone',
      description: music
        ? 'Anyone in the room can play, pause and seek the music.'
        : 'Anyone in the room can choose the video, play, pause and seek.',
    },
    {
      value: PLAYBACK_CONTROL.hostOnly,
      label: 'Only me',
      description: music
        ? 'You control the music. Everyone else listens along.'
        : 'You control the video. Everyone else watches along.',
    },
  ]
}

const QUEUE_OPTIONS = [
  {
    value: PLAYBACK_CONTROL.everyone,
    label: 'Everyone',
    description: 'Anyone in the room can add songs to the queue, and remove the ones they added.',
  },
  {
    value: PLAYBACK_CONTROL.hostOnly,
    label: 'Only me',
    description: 'You choose the songs. Everyone sees what plays next.',
  },
]

/** A choice between radio buttons, each named by its title and described by its explanation. */
function Choices({ legend, name, options, field }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="mt-3 space-y-2">
        {options.map(({ value, label, description }) => (
          <label key={value} className={choiceClass}>
            <input
              type="radio"
              value={value}
              aria-labelledby={`${name}-${value}-label`}
              aria-describedby={`${name}-${value}-description`}
              className="mt-1 size-4 accent-primary outline-none"
              {...field}
            />
            <span>
              <span id={`${name}-${value}-label`} className="block text-sm font-medium">
                {label}
              </span>
              <span
                id={`${name}-${value}-description`}
                className="mt-0.5 block text-sm text-muted-foreground"
              >
                {description}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

// Shared look of the choices on this form: a card around a radio button
const choiceClass =
  'flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:ring-3 has-focus-visible:ring-ring/50'

export function CreateRoomPage() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const createRoom = useCreateRoom()
  // /rooms/new?type=music opens with a music party chosen; a watch party is the default
  const initialType = roomTypeFromParam(searchParams.get('type')) ?? ROOM_TYPE.video
  const suggestedName = (type) => `${user.displayName}'s ${experienceOf(type).party}`.slice(0, 100)

  const {
    register,
    handleSubmit,
    control,
    getValues,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(createRoomSchema),
    defaultValues: {
      type: initialType,
      name: suggestedName(initialType),
      playbackControl: PLAYBACK_CONTROL.everyone,
      queueControl: PLAYBACK_CONTROL.everyone,
    },
  })
  const type = useWatch({ control, name: 'type' })
  const experience = experienceOf(type)

  // Switching between a watch party and a music party keeps a name the host typed, but swaps
  // a suggested one for the other kind's
  const typeField = register('type', {
    onChange: (event) => {
      const suggestions = Object.values(ROOM_TYPE).map(suggestedName)
      if (suggestions.includes(getValues('name'))) {
        setValue('name', suggestedName(event.target.value))
      }
    },
  })

  return (
    <FormCard
      title={experience.create}
      description="You will be the host. The room stays open for as long as you are in it."
      footer={
        <p>
          Have a room code? <CardLink to={joinRoomPath(type)}>{experience.join}</CardLink>
        </p>
      }
    >
      <form
        noValidate
        className="space-y-6"
        onSubmit={handleSubmit((values) => createRoom.mutate(values))}
      >
        <FormError>{createRoom.error?.message}</FormError>

        <fieldset>
          <legend className="text-sm font-medium">What are you hosting?</legend>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {TYPE_OPTIONS.map(({ value, Icon, description }) => (
              <label key={value} className={choiceClass}>
                <input
                  type="radio"
                  value={value}
                  aria-labelledby={`type-${value}-label`}
                  aria-describedby={`type-${value}-description`}
                  className="mt-1 size-4 accent-primary outline-none"
                  {...typeField}
                />
                <span>
                  <span
                    id={`type-${value}-label`}
                    className="flex items-center gap-1.5 text-sm font-medium"
                  >
                    <Icon className="size-4 text-brand" aria-hidden />
                    {experienceOf(value).partyLabel}
                  </span>
                  <span
                    id={`type-${value}-description`}
                    className="mt-0.5 block text-sm text-muted-foreground"
                  >
                    {description}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <FormField
          id="name"
          label="Room name"
          autoComplete="off"
          autoFocus
          error={errors.name?.message}
          {...register('name')}
        />

        <Choices
          legend={`Who can control the ${experience.subject}?`}
          name="control"
          options={controlOptions(type)}
          field={register('playbackControl')}
        />

        {type === ROOM_TYPE.music && (
          <Choices
            legend="Who can add songs?"
            name="queue"
            options={QUEUE_OPTIONS}
            field={register('queueControl')}
          />
        )}

        <SubmitButton pending={createRoom.isPending} pendingLabel="Creating your room…">
          Create room
        </SubmitButton>
      </form>
    </FormCard>
  )
}
