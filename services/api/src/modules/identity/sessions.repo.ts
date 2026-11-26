import { query } from '../../lib/db.js';
import type { Queryable } from '../../lib/db.js';
import type { SessionRecord, UserRecord, UserRole, UserStatus } from './identity.types.js';

/**
 * Session storage.
 *
 * A session row represents one refresh token. Rotation revokes the old row and
 * inserts a new one in the same family, so token reuse can be detected and the
 * whole family revoked.
 */

export interface SessionWithUser {
  readonly session: SessionRecord;
  readonly user: UserRecord;
}

interface SessionRow {
  id: string;
  user_id: string;
  family_id: string;
  expires_at: Date;
  revoked_at: Date | null;
  step_up_expires_at: Date | null;
}

interface SessionUserRow extends SessionRow {
  email: string;
  password_hash: string;
  role: UserRole;
  customer_id: string | null;
  status: UserStatus;
  failed_login_attempts: number;
  locked_until: Date | null;
}

const SESSION_JOIN = `
  SELECT s.id, s.user_id, s.family_id, s.expires_at, s.revoked_at, s.step_up_expires_at,
         u.email, u.password_hash, u.role, u.customer_id, u.status,
         u.failed_login_attempts, u.locked_until
    FROM sessions s
    JOIN users u ON u.id = s.user_id
`;

export async function createSession(
  db: Queryable,
  input: {
    id: string;
    userId: string;
    familyId: string;
    refreshTokenHash: string;
    expiresAt: Date;
    ipAddress: string | null;
    userAgent: string | null;
    stepUpExpiresAt?: Date | null;
  },
): Promise<SessionRecord> {
  const rows = await query<SessionRow>(
    db,
    `INSERT INTO sessions
       (id, user_id, family_id, refresh_token_hash, expires_at, ip_address, user_agent, step_up_expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, user_id, family_id, expires_at, revoked_at, step_up_expires_at`,
    [
      input.id,
      input.userId,
      input.familyId,
      input.refreshTokenHash,
      input.expiresAt,
      input.ipAddress,
      input.userAgent,
      input.stepUpExpiresAt ?? null,
    ],
  );

  const row = rows[0];
  if (row === undefined) throw new Error('Session insert returned no row');
  return toSessionRecord(row);
}

export async function findSessionByRefreshHash(
  db: Queryable,
  refreshTokenHash: string,
): Promise<SessionWithUser | null> {
  const rows = await query<SessionUserRow>(db, `${SESSION_JOIN} WHERE s.refresh_token_hash = $1`, [
    refreshTokenHash,
  ]);
  const row = rows[0];
  return row === undefined ? null : toSessionWithUser(row);
}

/**
 * Locks the session row while a refresh is evaluated. Without this, two
 * concurrent refreshes could both see one active token and rotate it twice.
 */
export async function findSessionByRefreshHashForUpdate(
  db: Queryable,
  refreshTokenHash: string,
): Promise<SessionWithUser | null> {
  const rows = await query<SessionUserRow>(
    db,
    `${SESSION_JOIN} WHERE s.refresh_token_hash = $1 FOR UPDATE OF s`,
    [refreshTokenHash],
  );
  const row = rows[0];
  return row === undefined ? null : toSessionWithUser(row);
}

export async function findSessionWithUser(
  db: Queryable,
  sessionId: string,
): Promise<SessionWithUser | null> {
  const rows = await query<SessionUserRow>(db, `${SESSION_JOIN} WHERE s.id = $1`, [sessionId]);
  const row = rows[0];
  return row === undefined ? null : toSessionWithUser(row);
}

export async function revokeSession(
  db: Queryable,
  sessionId: string,
  reason: string,
): Promise<void> {
  await query(
    db,
    `UPDATE sessions
        SET revoked_at = now(), revoked_reason = $2
      WHERE id = $1 AND revoked_at IS NULL`,
    [sessionId, reason],
  );
}

export async function revokeFamily(db: Queryable, familyId: string, reason: string): Promise<void> {
  await query(
    db,
    `UPDATE sessions
        SET revoked_at = now(), revoked_reason = $2
      WHERE family_id = $1 AND revoked_at IS NULL`,
    [familyId, reason],
  );
}

export async function setStepUpExpiry(
  db: Queryable,
  sessionId: string,
  expiresAt: Date,
): Promise<void> {
  await query(db, 'UPDATE sessions SET step_up_expires_at = $2 WHERE id = $1', [
    sessionId,
    expiresAt,
  ]);
}

export async function touchSession(db: Queryable, sessionId: string): Promise<void> {
  await query(db, 'UPDATE sessions SET last_used_at = now() WHERE id = $1', [sessionId]);
}

function toSessionRecord(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    familyId: row.family_id,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    stepUpExpiresAt: row.step_up_expires_at,
  };
}

function toSessionWithUser(row: SessionUserRow): SessionWithUser {
  return {
    session: toSessionRecord(row),
    user: {
      id: row.user_id,
      email: row.email,
      passwordHash: row.password_hash,
      role: row.role,
      customerId: row.customer_id,
      status: row.status,
      failedLoginAttempts: row.failed_login_attempts,
      lockedUntil: row.locked_until,
    },
  };
}
