import type { Pool, PoolClient, QueryResult } from 'pg';
import type { WorkerLogger } from './logger.js';

/**
 * Transactional outbox publisher.
 *
 * Rows are claimed with FOR UPDATE SKIP LOCKED, so two worker instances can
 * never publish the same event. Creating the notification and publishing the
 * event happen in one transaction: a failed notification keeps the event
 * pending instead of losing it.
 */

export interface OutboxEventRow {
  readonly id: string;
  readonly aggregate_type: string;
  readonly aggregate_id: string;
  readonly event_type: string;
  readonly payload: Record<string, unknown>;
  readonly attempts: number;
}

export interface OutboxResult {
  readonly published: number;
  readonly failed: number;
  readonly skipped: number;
}

interface NotificationTemplate {
  readonly subject: string;
  readonly body: (payload: Record<string, unknown>) => string;
}

const TEMPLATES: Readonly<Record<string, NotificationTemplate>> = {
  'transfer.posted': {
    subject: 'Transfer posted',
    body: (payload) => `Your transfer ${readText(payload.reference)} was posted successfully.`,
  },
  'dispute.opened': {
    subject: 'Dispute received',
    body: (payload) =>
      `Dispute ${readText(payload.disputeId)} has been opened and queued for review.`,
  },
  'payment.requested': {
    subject: 'Payment requested',
    body: (payload) =>
      `Payment ${readText(payload.paymentId)} was requested with ${readText(payload.provider)}.`,
  },
};

export async function publishOutbox(
  pool: Pool,
  logger: WorkerLogger,
  batchSize: number,
  maxAttempts: number,
): Promise<OutboxResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await claimEvents(client, batchSize, maxAttempts);

    let published = 0;
    let failed = 0;
    let skipped = 0;

    for (const event of found.rows) {
      try {
        const queued = await queueNotification(client, event);
        await client.query(
          `UPDATE outbox_events
              SET status = 'published', attempts = attempts + 1, published_at = now()
            WHERE id = $1`,
          [event.id],
        );
        if (queued) published += 1;
        else skipped += 1;
      } catch (error) {
        failed += 1;
        await client.query(
          `UPDATE outbox_events
              SET status = 'failed',
                  attempts = attempts + 1,
                  available_at = now() + (LEAST(attempts + 1, 5) * interval '5 seconds')
            WHERE id = $1`,
          [event.id],
        );
        logger.warn('outbox event publish failed', {
          eventId: event.id,
          eventType: event.event_type,
          error: error instanceof Error ? error.message : 'unknown error',
        });
      }
    }

    await client.query('COMMIT');
    return { published, failed, skipped };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** Claims a batch without blocking other worker instances. */
function claimEvents(
  client: PoolClient,
  batchSize: number,
  maxAttempts: number,
): Promise<QueryResult<OutboxEventRow>> {
  return client.query<OutboxEventRow>(
    `SELECT id, aggregate_type, aggregate_id, event_type, payload, attempts
       FROM outbox_events
      WHERE status IN ('pending', 'failed')
        AND attempts < $2
        AND available_at <= now()
      ORDER BY available_at, created_at, id
      LIMIT $1
      FOR UPDATE SKIP LOCKED`,
    [batchSize, maxAttempts],
  );
}

/** Returns true when a notification was queued; false when no user needed one. */
async function queueNotification(client: PoolClient, event: OutboxEventRow): Promise<boolean> {
  const template = TEMPLATES[event.event_type];
  const actorUserId = readText(event.payload.actorUserId);
  if (template === undefined || actorUserId === '') return false;

  const users = await client.query<{ email: string }>('SELECT email FROM users WHERE id = $1', [
    actorUserId,
  ]);
  const email = users.rows[0]?.email;
  if (email === undefined || email.trim() === '') return false;

  await client.query(
    `INSERT INTO notifications (user_id, channel, recipient, subject, body)
     VALUES ($1, 'email', $2, $3, $4)`,
    [actorUserId, email, template.subject, template.body(event.payload)],
  );
  return true;
}

function readText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
