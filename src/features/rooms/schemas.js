import { z } from 'zod'
import { PLAYBACK_CONTROL, ROOM_CODE_LENGTH } from '@/constants/rooms'
import { normalizeRoomCode } from '@/utils/roomCode'

// These mirror the backend's validation (CreateRoomRequest and its room code format).

export const createRoomSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Give your watch party a name')
    .max(100, 'Use 100 characters or fewer'),
  playbackControl: z.enum([PLAYBACK_CONTROL.everyone, PLAYBACK_CONTROL.hostOnly]),
})

export const joinRoomSchema = z.object({
  // Accepts what people actually paste: lower case, with spaces. The result is the canonical code.
  code: z
    .string()
    .trim()
    .min(1, 'Enter the room code')
    .transform((value) => normalizeRoomCode(value) ?? '')
    .refine((code) => code !== '', `Room codes are ${ROOM_CODE_LENGTH} letters and numbers`),
})
