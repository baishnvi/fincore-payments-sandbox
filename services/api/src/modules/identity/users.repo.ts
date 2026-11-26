import { query } from '../../lib/db.js';
import type { Queryable } from '../../lib/db.js';
import type { UserRecord, UserRole, UserStatus } from './identity.types.js';

/**
 * Users table access. Every query that returns a user row maps it through
 * `toUserRecord`, so column naming never leaks into the rest of the code.
 */

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  role: UserRole;
  customer_id: string | null;
  status: UserStatus;
  failed_login_attempts: number;
  locked_until: Date | null;
}

const USER_COLUMNS = `
  id, email, password_hash, role, customer_id, status, failed_login_attempts, locked_until
`;

export async function findUserByEmail(db: Queryable, email: string): Promise<UserRecord | null> {
  const rows = await query<UserRow>(
    db,
    `SELECT ${USER_COLUMNS} FROM users WHERE lower(email) = lower($1)`,
    [email],
  );
  return rows[0] === undefined ? null : toUserRecord(rows[0]);
}

export async function findUserById(db: Queryable, userId: string): Promise<UserRecord | null> {
  const rows = await query<UserRow>(db, `SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [
    userId,
  ]);
  return rows[0] === undefined ? null : toUserRecord(rows[0]);
}

export async function createUser(
  db: Queryable,
  input: {
    email: string;
    passwordHash: string;
    role: UserRole;
    customerId?: string | null;
  },
): Promise<UserRecord> {
  const rows = await query<UserRow>(
    db,
    `INSERT INTO users (email, password_hash, role, customer_id)
     VALUES ($1, $2, $3, $4)
     RETURNING ${USER_COLUMNS}`,
    [input.email, input.passwordHash, input.role, input.customerId ?? null],
  );

  const row = rows[0];
  if (row === undefined) throw new Error('User insert returned no row');
  return toUserRecord(row);
}

/**
 * Counts a failed password attempt and locks the account once the limit is
 * reached. An active lock is never extended by further guesses, and an expired
 * lock starts a fresh five-attempt window instead of re-locking immediately.
 */
export async function registerFailedLogin(
  db: Queryable,
  userId: string,
  maxAttempts: number,
  lockMinutes: number,
): Promise<{ attempts: number; lockedUntil: Date | null }> {
  const rows = await query<{ failed_login_attempts: number; locked_until: Date | null }>(
    db,
    `WITH current AS (
       SELECT failed_login_attempts, locked_until
         FROM users
        WHERE id = $1
          FOR UPDATE
     ),
     counted AS (
       SELECT
         CASE
           WHEN locked_until > now() THEN failed_login_attempts
           WHEN locked_until IS NOT NULL THEN 1
           ELSE failed_login_attempts + 1
         END AS attempts,
         locked_until,
         (locked_until IS NULL OR locked_until <= now()) AS can_change
       FROM current
     )
     UPDATE users
        SET failed_login_attempts = counted.attempts,
            locked_until = CASE
              WHEN counted.locked_until > now() THEN counted.locked_until
              WHEN counted.can_change AND counted.attempts >= $2
                THEN now() + make_interval(mins => $3)
              ELSE NULL
            END
       FROM counted
      WHERE users.id = $1
      RETURNING users.failed_login_attempts, users.locked_until`,
    [userId, maxAttempts, lockMinutes],
  );

  const row = rows[0];
  return { attempts: row?.failed_login_attempts ?? 0, lockedUntil: row?.locked_until ?? null };
}

export async function registerSuccessfulLogin(db: Queryable, userId: string): Promise<void> {
  await query(
    db,
    `UPDATE users
        SET failed_login_attempts = 0,
            locked_until = NULL,
            last_login_at = now()
      WHERE id = $1`,
    [userId],
  );
}

function toUserRecord(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    customerId: row.customer_id,
    status: row.status,
    failedLoginAttempts: row.failed_login_attempts,
    lockedUntil: row.locked_until,
  };
}
