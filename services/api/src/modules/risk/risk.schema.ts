import { z } from 'zod';

const MONEY_PATTERN = /^\d{1,16}(?:\.\d{1,4})?$/;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const riskQuerySchema = z.object({
  customerId: z.string().regex(UUID_PATTERN, 'A valid customer id is required'),
});

export const riskScoreSchema = z.object({
  amount: z.string().regex(MONEY_PATTERN, 'Use a decimal amount with at most four places'),
  averageBalance: z.string().regex(MONEY_PATTERN, 'Use a decimal amount with at most four places'),
  velocityLastHour: z.number().int().min(0).max(1000),
  hour: z.number().int().min(0).max(23),
  newDevice: z.boolean(),
  crossBorder: z.boolean(),
  priorDisputes: z.number().int().min(0).max(1000),
});
