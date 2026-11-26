import { query } from '../../lib/db.js';
import type { Queryable } from '../../lib/db.js';

export type ProviderPaymentStatus = 'pending' | 'authorized' | 'captured' | 'failed' | 'refunded';
export type NotificationStatus = 'queued' | 'sent' | 'failed';

export interface ProviderPaymentRecord {
  readonly id: string;
  readonly transactionId: string;
  readonly provider: string;
  readonly providerPaymentId: string;
  readonly status: ProviderPaymentStatus;
  readonly amount: string;
  readonly currency: string;
}

interface ProviderPaymentRow {
  id: string;
  transaction_id: string;
  provider: string;
  provider_payment_id: string;
  status: ProviderPaymentStatus;
  amount: string;
  currency: string;
}

export async function createProviderPayment(
  db: Queryable,
  input: {
    transactionId: string;
    provider: string;
    providerPaymentId: string;
    idempotencyKey: string;
    amount: string;
    currency: string;
    rawPayload: Record<string, unknown>;
  },
): Promise<ProviderPaymentRecord> {
  const rows = await query<ProviderPaymentRow>(
    db,
    `INSERT INTO provider_payments
       (transaction_id, provider, provider_payment_id, idempotency_key, amount, currency, raw_payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
     RETURNING id, transaction_id, provider, provider_payment_id, status, amount, currency`,
    [
      input.transactionId,
      input.provider,
      input.providerPaymentId,
      input.idempotencyKey,
      input.amount,
      input.currency,
      JSON.stringify(input.rawPayload),
    ],
  );
  const row = rows[0];
  if (row === undefined) throw new Error('provider payment insert returned no row');
  return toPayment(row);
}

export async function findProviderPayment(
  db: Queryable,
  id: string,
): Promise<ProviderPaymentRecord | null> {
  const rows = await query<ProviderPaymentRow>(
    db,
    `SELECT id, transaction_id, provider, provider_payment_id, status, amount, currency
       FROM provider_payments
      WHERE id = $1`,
    [id],
  );
  const row = rows[0];
  return row === undefined ? null : toPayment(row);
}

export async function listProviderPayments(
  db: Queryable,
  transactionId: string | null,
): Promise<ProviderPaymentRecord[]> {
  const rows = await query<ProviderPaymentRow>(
    db,
    `SELECT id, transaction_id, provider, provider_payment_id, status, amount, currency
       FROM provider_payments
      WHERE ($1::uuid IS NULL OR transaction_id = $1)
      ORDER BY created_at DESC, id DESC
      LIMIT 200`,
    [transactionId],
  );
  return rows.map(toPayment);
}

export async function findPaymentByProviderId(
  db: Queryable,
  provider: string,
  providerPaymentId: string,
): Promise<ProviderPaymentRecord | null> {
  const rows = await query<ProviderPaymentRow>(
    db,
    `SELECT id, transaction_id, provider, provider_payment_id, status, amount, currency
       FROM provider_payments
      WHERE provider = $1 AND provider_payment_id = $2`,
    [provider, providerPaymentId],
  );
  const row = rows[0];
  return row === undefined ? null : toPayment(row);
}

export async function updateProviderPaymentStatus(
  db: Queryable,
  id: string,
  status: ProviderPaymentStatus,
): Promise<ProviderPaymentRecord | null> {
  const rows = await query<ProviderPaymentRow>(
    db,
    `UPDATE provider_payments
        SET status = $2
      WHERE id = $1
        AND status NOT IN ('captured', 'refunded', 'failed')
     RETURNING id, transaction_id, provider, provider_payment_id, status, amount, currency`,
    [id, status],
  );
  const row = rows[0];
  return row === undefined ? null : toPayment(row);
}

export interface WebhookRecord {
  readonly id: string;
  readonly provider: string;
  readonly eventId: string;
  readonly signatureValid: boolean;
  readonly processedAt: Date | null;
  readonly duplicate: boolean;
}

export async function recordWebhook(
  db: Queryable,
  input: {
    provider: string;
    eventId: string;
    signatureValid: boolean;
    payload: Record<string, unknown>;
  },
): Promise<WebhookRecord> {
  const rows = await query<{
    id: string;
    provider: string;
    event_id: string;
    signature_valid: boolean;
    processed_at: Date | null;
    inserted: boolean;
  }>(
    db,
    `INSERT INTO provider_webhook_events (provider, event_id, signature_valid, payload, processed_at)
     VALUES ($1, $2, $3, $4::jsonb, CASE WHEN $3 THEN now() ELSE NULL END)
     ON CONFLICT (provider, event_id) DO UPDATE SET signature_valid = EXCLUDED.signature_valid
     RETURNING id, provider, event_id, signature_valid, processed_at, (xmax = 0) AS inserted`,
    [input.provider, input.eventId, input.signatureValid, JSON.stringify(input.payload)],
  );
  const row = rows[0];
  if (row === undefined) throw new Error('webhook insert returned no row');
  return {
    id: row.id,
    provider: row.provider,
    eventId: row.event_id,
    signatureValid: row.signature_valid,
    processedAt: row.processed_at,
    // A replay takes the ON CONFLICT branch, where xmax is non-zero. Using the
    // insert flag is reliable even when processed_at was set on the first call.
    duplicate: !row.inserted,
  };
}

export interface NotificationRecord {
  readonly id: string;
  readonly userId: string;
  readonly channel: string;
  readonly recipient: string;
  readonly subject: string;
  readonly status: NotificationStatus;
  readonly attempts: number;
  readonly sentAt: Date | null;
}

export async function listNotifications(
  db: Queryable,
  userId: string | null,
): Promise<NotificationRecord[]> {
  const rows = await query<{
    id: string;
    user_id: string;
    channel: string;
    recipient: string;
    subject: string;
    status: NotificationStatus;
    attempts: number;
    sent_at: Date | null;
  }>(
    db,
    `SELECT id, user_id, channel, recipient, subject, status, attempts, sent_at
       FROM notifications
      WHERE ($1::uuid IS NULL OR user_id = $1)
      ORDER BY created_at DESC
      LIMIT 200`,
    [userId],
  );
  return rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    channel: row.channel,
    recipient: row.recipient,
    subject: row.subject,
    status: row.status,
    attempts: row.attempts,
    sentAt: row.sent_at,
  }));
}

function toPayment(row: ProviderPaymentRow): ProviderPaymentRecord {
  return {
    id: row.id,
    transactionId: row.transaction_id,
    provider: row.provider,
    providerPaymentId: row.provider_payment_id,
    status: row.status,
    amount: row.amount,
    currency: row.currency,
  };
}
