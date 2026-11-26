import { z } from 'zod';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const confirmTransactionParamsSchema = z.object({
  transactionId: z.string().regex(UUID_PATTERN, 'A valid transaction id is required'),
});

export const transactionIdSchema = confirmTransactionParamsSchema;

export const statementParamsSchema = z.object({
  accountId: z.string().regex(UUID_PATTERN, 'A valid account id is required'),
});

export const transactionQuerySchema = z.object({
  customerId: z.string().regex(UUID_PATTERN).optional(),
});
