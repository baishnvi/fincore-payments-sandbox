import { z } from 'zod';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const createTransferSchema = z
  .object({
    fromAccountId: z.string().regex(UUID_PATTERN, 'A valid source account id is required'),
    toAccountId: z.string().regex(UUID_PATTERN).optional(),
    beneficiaryId: z.string().regex(UUID_PATTERN).optional(),
    amount: z
      .string()
      .regex(/^\d{1,16}(?:\.\d{1,4})?$/, 'Use a decimal amount with at most four places'),
    currency: z.string().regex(/^[A-Z]{3}$/, 'A three-letter currency code is required'),
    idempotencyKey: z.string().min(8).max(120),
    description: z.string().trim().max(280).optional(),
  })
  .refine((value) => value.toAccountId !== undefined || value.beneficiaryId !== undefined, {
    error: 'A destination account or beneficiary is required',
    path: ['toAccountId'],
  })
  .refine((value) => !(value.toAccountId !== undefined && value.beneficiaryId !== undefined), {
    error: 'Choose an internal account or a beneficiary, not both',
    path: ['beneficiaryId'],
  });
