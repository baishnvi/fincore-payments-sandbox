import { z } from 'zod';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = ['open', 'investigating', 'resolved', 'rejected'] as const;

export const createDisputeSchema = z.object({
  transactionId: z.string().regex(UUID_PATTERN, 'A valid transaction id is required'),
  reason: z.string().trim().min(3).max(80),
  details: z.string().trim().min(10).max(2000),
});

export const disputeIdSchema = z.object({
  disputeId: z.string().regex(UUID_PATTERN, 'A valid dispute id is required'),
});

export const disputeQuerySchema = z.object({
  customerId: z.string().regex(UUID_PATTERN).optional(),
  status: z.enum(STATUSES).optional(),
});

export const updateDisputeSchema = z.object({
  status: z.enum(STATUSES),
  resolution: z.string().trim().min(10).max(2000).nullable(),
  message: z.string().trim().min(2).max(2000).optional(),
});
