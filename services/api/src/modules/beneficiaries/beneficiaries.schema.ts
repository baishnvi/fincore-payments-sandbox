import { z } from 'zod';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const createBeneficiarySchema = z.object({
  label: z.string().trim().min(2).max(60),
  accountNumberLast4: z.string().regex(/^[0-9]{4}$/, 'Only the last four digits are accepted'),
  bankCode: z.string().regex(/^[A-Za-z0-9]{4,16}$/, 'A valid bank code is required'),
  currency: z.string().regex(/^[A-Z]{3}$/, 'A three-letter currency code is required'),
});

export const beneficiaryIdSchema = z.object({
  beneficiaryId: z.string().regex(UUID_PATTERN, 'A valid beneficiary id is required'),
});
