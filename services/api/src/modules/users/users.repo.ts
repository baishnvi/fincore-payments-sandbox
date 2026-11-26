import { query } from '../../lib/db.js';
import type { Queryable } from '../../lib/db.js';

export interface UserSummary {
  readonly id: string;
  readonly email: string;
  readonly role: string;
  readonly status: string;
  readonly customerId: string | null;
  readonly failedLoginAttempts: number;
  readonly lockedUntil: Date | null;
  readonly createdAt: Date;
}

interface UserRow {
  id: string;
  email: string;
  role: string;
  status: string;
  customer_id: string | null;
  failed_login_attempts: number;
  locked_until: Date | null;
  created_at: Date;
}

export async function listUsers(db: Queryable): Promise<UserSummary[]> {
  const rows = await query<UserRow>(
    db,
    `SELECT id, email, role, status, customer_id, failed_login_attempts, locked_until, created_at
       FROM users
      ORDER BY created_at DESC, id DESC
      LIMIT 200`,
  );
  return rows.map(toSummary);
}

export async function findUser(db: Queryable, id: string): Promise<UserSummary | null> {
  const rows = await query<UserRow>(
    db,
    `SELECT id, email, role, status, customer_id, failed_login_attempts, locked_until, created_at
       FROM users
      WHERE id = $1`,
    [id],
  );
  const row = rows[0];
  return row === undefined ? null : toSummary(row);
}

export async function updateUserStatus(
  db: Queryable,
  id: string,
  status: 'active' | 'locked' | 'disabled',
): Promise<UserSummary | null> {
  const rows = await query<UserRow>(
    db,
    `UPDATE users
        SET status = $2::user_status,
            locked_until = CASE WHEN $2::user_status = 'locked'
              THEN now() + interval '15 minutes' ELSE NULL END,
            failed_login_attempts = CASE WHEN $2::user_status = 'locked'
              THEN failed_login_attempts ELSE 0 END
      WHERE id = $1
     RETURNING id, email, role, status, customer_id, failed_login_attempts, locked_until, created_at`,
    [id, status],
  );
  const row = rows[0];
  return row === undefined ? null : toSummary(row);
}

function toSummary(row: UserRow): UserSummary {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    status: row.status,
    customerId: row.customer_id,
    failedLoginAttempts: row.failed_login_attempts,
    lockedUntil: row.locked_until,
    createdAt: row.created_at,
  };
}
