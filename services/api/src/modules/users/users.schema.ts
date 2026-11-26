import { z } from 'zod';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const userIdSchema = z.object({
  userId: z.string().regex(UUID_PATTERN, 'A valid user id is required'),
});

export const userStatusSchema = z.object({
  status: z.enum(['active', 'locked', 'disabled']),
});
