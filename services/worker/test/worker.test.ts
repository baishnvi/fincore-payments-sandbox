import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import type { PoolClient } from 'pg';
import { loadWorkerConfig } from '../src/config.js';
import { runOnce } from '../src/index.js';
import { silentLogger } from '../src/logger.js';
import { deliverNotifications } from '../src/notifications.js';
import { publishOutbox } from '../src/outbox.js';

const HASH = 'scrypt$16384$8$1$YWJjZGVmZ2g=$YWJjZGVmZ2g=';
const config = loadWorkerConfig();
let pool: Pool;

beforeAll(() => {
  pool = new Pool({
    connectionString: config.databaseUrl,
    options: '-c search_path=worker_test,public',
    max: 5,
  });
});

beforeEach(async () => {
  await pool.query(`
    TRUNCATE notifications, outbox_events, idempotency_keys, dispute_messages,
              disputes, beneficiaries, provider_payments, settlements,
              risk_assessments, ledger_entries, transactions, accounts,
              users, customers RESTART IDENTITY CASCADE
  `);
});

afterAll(async () => {
  await pool.end();
});

async function seedCustomer(): Promise<{ customerId: string; userId: string }> {
  const customerId = randomUUID();
  const userId = randomUUID();
  await pool.query(
    `INSERT INTO customers (id, full_name, email) VALUES ($1, 'Test Customer', 'customer@test.invalid')`,
    [customerId],
  );
  await pool.query(
    `INSERT INTO users (id, email, password_hash, role, customer_id)
     VALUES ($1, 'worker@test.invalid', $2, 'customer', $3)`,
    [userId, HASH, customerId],
  );
  return { customerId, userId };
}

async function insertEvent(
  client: PoolClient,
  eventType: string,
  payload: Record<string, unknown>,
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO outbox_events (aggregate_type, aggregate_id, event_type, payload)
     VALUES ('transaction', $1, $2, $3::jsonb) RETURNING id`,
    [randomUUID(), eventType, JSON.stringify(payload)],
  );
  const id = result.rows[0]?.id;
  if (id === undefined) throw new Error('event insert returned no row');
  return id;
}

describe('transactional outbox publisher', () => {
  it('turns a transfer event into a queued notification and publishes the event', async () => {
    const { userId } = await seedCustomer();
    const client = await pool.connect();
    try {
      const eventId = await insertEvent(client, 'transfer.posted', {
        transactionId: randomUUID(),
        reference: 'TR-WORKER-1',
        actorUserId: userId,
        amount: '10.0000',
        currency: 'INR',
      });

      const result = await publishOutbox(pool, silentLogger, 10, 5);
      expect(result).toEqual({ published: 1, failed: 0, skipped: 0 });

      const event = await client.query<{ status: string }>(
        'SELECT status FROM outbox_events WHERE id = $1',
        [eventId],
      );
      expect(event.rows[0]?.status).toBe('published');

      const notes = await client.query<{ subject: string; status: string }>(
        'SELECT subject, status FROM notifications',
      );
      expect(notes.rows).toHaveLength(1);
      expect(notes.rows[0]?.subject).toBe('Transfer posted');
      expect(notes.rows[0]?.status).toBe('queued');
    } finally {
      client.release();
    }
  });

  it('publishes an event with no recipient without queueing a notification', async () => {
    const client = await pool.connect();
    try {
      await insertEvent(client, 'payment.requested', { paymentId: 'PP-1', provider: 'sandbox' });
      const result = await publishOutbox(pool, silentLogger, 10, 5);
      expect(result).toEqual({ published: 0, failed: 0, skipped: 1 });
      const notes = await pool.query('SELECT id FROM notifications');
      expect(notes.rows).toHaveLength(0);
    } finally {
      client.release();
    }
  });

  it('honours the batch size and leaves later events for the next pass', async () => {
    const { userId } = await seedCustomer();
    const client = await pool.connect();
    try {
      for (let index = 0; index < 3; index += 1) {
        await insertEvent(client, 'transfer.posted', {
          reference: `TR-${String(index)}`,
          actorUserId: userId,
        });
      }
      expect(await publishOutbox(pool, silentLogger, 1, 5)).toMatchObject({ published: 1 });
      expect(await publishOutbox(pool, silentLogger, 1, 5)).toMatchObject({ published: 1 });
      expect(await publishOutbox(pool, silentLogger, 1, 5)).toMatchObject({ published: 1 });
      expect(await publishOutbox(pool, silentLogger, 1, 5)).toMatchObject({ published: 0 });
    } finally {
      client.release();
    }
  });
});

describe('notification delivery', () => {
  it('marks a queued notification as sent with a local provider id', async () => {
    const { userId } = await seedCustomer();
    await pool.query(
      `INSERT INTO notifications (user_id, channel, recipient, subject, body)
       VALUES ($1, 'email', 'worker@test.invalid', 'Test subject', 'Test body')`,
      [userId],
    );

    const result = await deliverNotifications(pool, silentLogger, 10, 5);
    expect(result).toEqual({ sent: 1, failed: 0 });

    const row = await pool.query<{ status: string; provider_message_id: string }>(
      'SELECT status, provider_message_id FROM notifications',
    );
    expect(row.rows[0]?.status).toBe('sent');
    expect(row.rows[0]?.provider_message_id).toMatch(/^local-/);
  });

  it('retries a failed delivery and stops at the attempt limit', async () => {
    const { userId } = await seedCustomer();
    await pool.query(
      `INSERT INTO notifications (user_id, channel, recipient, subject, body)
       VALUES ($1, 'email', 'not-an-email', 'Test subject', 'Test body')`,
      [userId],
    );

    expect(await deliverNotifications(pool, silentLogger, 10, 2)).toEqual({ sent: 0, failed: 1 });
    expect(await deliverNotifications(pool, silentLogger, 10, 2)).toEqual({ sent: 0, failed: 1 });
    expect(await deliverNotifications(pool, silentLogger, 10, 2)).toEqual({ sent: 0, failed: 0 });

    const row = await pool.query<{ attempts: number; status: string }>(
      'SELECT attempts, status FROM notifications',
    );
    expect(row.rows[0]?.attempts).toBe(2);
    expect(row.rows[0]?.status).toBe('failed');
  });
});

describe('one worker cycle', () => {
  it('publishes the outbox then delivers the notification in a single run', async () => {
    const { userId } = await seedCustomer();
    const client = await pool.connect();
    try {
      await insertEvent(client, 'dispute.opened', { disputeId: randomUUID(), actorUserId: userId });
    } finally {
      client.release();
    }

    const result = await runOnce(pool, silentLogger, config);
    expect(result.outbox.published).toBe(1);
    expect(result.notifications.sent).toBe(1);

    const outbox = await pool.query<{ status: string }>('SELECT status FROM outbox_events');
    const notes = await pool.query<{ status: string }>('SELECT status FROM notifications');
    expect(outbox.rows[0]?.status).toBe('published');
    expect(notes.rows[0]?.status).toBe('sent');
  });
});
