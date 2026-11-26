import { query } from '../../lib/db.js';
import type { Queryable } from '../../lib/db.js';

export type DisputeStatus = 'open' | 'investigating' | 'resolved' | 'rejected';

export interface DisputeRecord {
  readonly id: string;
  readonly transactionId: string;
  readonly customerId: string;
  readonly reason: string;
  readonly details: string;
  readonly status: DisputeStatus;
  readonly resolution: string | null;
  readonly createdAt: Date;
}

interface DisputeRow {
  id: string;
  transaction_id: string;
  customer_id: string;
  reason: string;
  details: string;
  status: DisputeStatus;
  resolution: string | null;
  created_at: Date;
}

export async function createDispute(
  db: Queryable,
  input: {
    transactionId: string;
    customerId: string;
    reason: string;
    details: string;
  },
): Promise<DisputeRecord> {
  const rows = await query<DisputeRow>(
    db,
    `INSERT INTO disputes (transaction_id, customer_id, reason, details)
     VALUES ($1, $2, $3, $4)
     RETURNING id, transaction_id, customer_id, reason, details, status, resolution, created_at`,
    [input.transactionId, input.customerId, input.reason, input.details],
  );
  const row = rows[0];
  if (row === undefined) throw new Error('dispute insert returned no row');
  return toRecord(row);
}

export async function listDisputes(
  db: Queryable,
  customerId: string | null,
  status: DisputeStatus | null,
): Promise<DisputeRecord[]> {
  const rows = await query<DisputeRow>(
    db,
    `SELECT id, transaction_id, customer_id, reason, details, status, resolution, created_at
       FROM disputes
      WHERE ($1::uuid IS NULL OR customer_id = $1)
        AND ($2::dispute_status IS NULL OR status = $2)
      ORDER BY created_at DESC, id DESC`,
    [customerId, status],
  );
  return rows.map(toRecord);
}

export async function findDispute(db: Queryable, id: string): Promise<DisputeRecord | null> {
  const rows = await query<DisputeRow>(
    db,
    `SELECT id, transaction_id, customer_id, reason, details, status, resolution, created_at
       FROM disputes
      WHERE id = $1`,
    [id],
  );
  const row = rows[0];
  return row === undefined ? null : toRecord(row);
}

export async function updateDispute(
  db: Queryable,
  id: string,
  status: DisputeStatus,
  resolution: string | null,
): Promise<DisputeRecord | null> {
  const rows = await query<DisputeRow>(
    db,
    `UPDATE disputes
        SET status = $2::dispute_status,
            resolution = $3,
            resolved_at = CASE WHEN $2::dispute_status IN ('resolved', 'rejected')
              THEN now() ELSE NULL END
      WHERE id = $1
        AND status NOT IN ('resolved', 'rejected')
     RETURNING id, transaction_id, customer_id, reason, details, status, resolution, created_at`,
    [id, status, resolution],
  );
  const row = rows[0];
  return row === undefined ? null : toRecord(row);
}

export interface DisputeMessageRecord {
  readonly id: string;
  readonly authorUserId: string;
  readonly body: string;
  readonly createdAt: Date;
}

export async function addDisputeMessage(
  db: Queryable,
  input: { disputeId: string; authorUserId: string; body: string },
): Promise<DisputeMessageRecord> {
  const rows = await query<{
    id: string;
    author_user_id: string;
    body: string;
    created_at: Date;
  }>(
    db,
    `INSERT INTO dispute_messages (dispute_id, author_user_id, body)
     VALUES ($1, $2, $3)
     RETURNING id::text, author_user_id, body, created_at`,
    [input.disputeId, input.authorUserId, input.body],
  );
  const row = rows[0];
  if (row === undefined) throw new Error('dispute message insert returned no row');
  return {
    id: row.id,
    authorUserId: row.author_user_id,
    body: row.body,
    createdAt: row.created_at,
  };
}

export async function listDisputeMessages(
  db: Queryable,
  disputeId: string,
): Promise<DisputeMessageRecord[]> {
  const rows = await query<{
    id: string;
    author_user_id: string;
    body: string;
    created_at: Date;
  }>(
    db,
    `SELECT id::text, author_user_id, body, created_at
       FROM dispute_messages
      WHERE dispute_id = $1
      ORDER BY id`,
    [disputeId],
  );
  return rows.map((row) => ({
    id: row.id,
    authorUserId: row.author_user_id,
    body: row.body,
    createdAt: row.created_at,
  }));
}

function toRecord(row: DisputeRow): DisputeRecord {
  return {
    id: row.id,
    transactionId: row.transaction_id,
    customerId: row.customer_id,
    reason: row.reason,
    details: row.details,
    status: row.status,
    resolution: row.resolution,
    createdAt: row.created_at,
  };
}
