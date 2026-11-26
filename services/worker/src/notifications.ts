import type { Pool } from 'pg';
import type { WorkerLogger } from './logger.js';

/**
 * Local notification adapter. Nothing leaves the process: a "delivery" is a
 * deterministic provider message id written to the database, which is enough
 * to demonstrate retry, audit and outbox behaviour without real credentials.
 */

export interface DeliveryResult {
  readonly sent: number;
  readonly failed: number;
}

interface QueuedNotification {
  readonly id: string;
  readonly recipient: string;
  readonly attempts: number;
}

export async function deliverNotifications(
  pool: Pool,
  logger: WorkerLogger,
  batchSize: number,
  maxAttempts: number,
): Promise<DeliveryResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query<QueuedNotification>(
      `SELECT id, recipient, attempts
         FROM notifications
        WHERE status IN ('queued', 'failed')
          AND attempts < $2
        ORDER BY created_at, id
        LIMIT $1
        FOR UPDATE SKIP LOCKED`,
      [batchSize, maxAttempts],
    );

    let sent = 0;
    let failed = 0;

    for (const notification of found.rows) {
      try {
        const providerMessageId = deliver(notification);
        await client.query(
          `UPDATE notifications
              SET status = 'sent', attempts = attempts + 1,
                  sent_at = now(), provider_message_id = $2
            WHERE id = $1`,
          [notification.id, providerMessageId],
        );
        sent += 1;
      } catch (error) {
        failed += 1;
        await client.query(
          `UPDATE notifications
              SET status = 'failed', attempts = attempts + 1
            WHERE id = $1`,
          [notification.id],
        );
        logger.warn('notification delivery failed', {
          notificationId: notification.id,
          error: error instanceof Error ? error.message : 'unknown error',
        });
      }
    }

    await client.query('COMMIT');
    return { sent, failed };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

function deliver(notification: QueuedNotification): string {
  if (!notification.recipient.includes('@')) {
    throw new Error('Local adapter requires an email-shaped recipient');
  }
  return `local-${notification.id}`;
}
