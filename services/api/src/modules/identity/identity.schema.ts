import { z } from 'zod';

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIX_DIGIT_CODE = /^\d{6}$/;

export const loginSchema = z.object({
  email: z.string().trim().regex(EMAIL_PATTERN, 'A valid email is required'),
  password: z.string().min(1).max(200),
});

export const mfaVerifySchema = z.object({
  challengeId: z.string().regex(UUID_PATTERN, 'A valid challenge id is required'),
  code: z.string().regex(SIX_DIGIT_CODE, 'A six-digit code is required'),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(300),
});

export const stepUpStartSchema = z.object({
  password: z.string().min(1).max(200),
});

export const stepUpVerifySchema = z.object({
  challengeId: z.string().regex(UUID_PATTERN, 'A valid challenge id is required'),
  code: z.string().regex(SIX_DIGIT_CODE, 'A six-digit code is required'),
});

export const confirmTransactionParamsSchema = z.object({
  transactionId: z.string().regex(UUID_PATTERN, 'A valid transaction id is required'),
});
