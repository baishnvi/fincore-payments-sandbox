import { z } from 'zod';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const initiatePaymentSchema = z.object({
  transactionId: z.string().regex(UUID_PATTERN, 'A valid transaction id is required'),
  provider: z.string().trim().min(2).max(40),
  providerPaymentId: z.string().trim().min(2).max(120).optional(),
  idempotencyKey: z.string().min(8).max(120),
});

export const paymentIdSchema = z.object({
  paymentId: z.string().regex(UUID_PATTERN, 'A valid payment id is required'),
});

export const paymentQuerySchema = z.object({
  transactionId: z.string().regex(UUID_PATTERN).optional(),
});

export const webhookSchema = z.object({
  provider: z.string().trim().min(2).max(40),
  eventId: z.string().trim().min(2).max(120),
  payload: z.record(z.string(), z.unknown()),
});

export const notificationQuerySchema = z.object({
  userId: z.string().regex(UUID_PATTERN).optional(),
});

export const settlementSchema = z.object({
  provider: z.string().trim().min(2).max(40),
  providerSettlementId: z.string().trim().min(2).max(120),
  amount: z
    .string()
    .regex(/^\d{1,16}(?:\.\d{1,4})?$/, 'Use a decimal amount with at most four places'),
  currency: z.string().regex(/^[A-Z]{3}$/, 'A three-letter currency code is required'),
  settledAt: z.iso.datetime(),
});

export const settlementQuerySchema = z.object({
  provider: z.string().trim().min(2).max(40).optional(),
});

export const reconciliationQuerySchema = z.object({
  provider: z.string().trim().min(2).max(40),
  periodStart: z.iso.datetime(),
  periodEnd: z.iso.datetime(),
});
