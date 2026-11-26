import { query } from '../../lib/db.js';
import type { Queryable } from '../../lib/db.js';
import type { MfaPurpose } from './identity.types.js';

/**
 * One-time code challenges. Only the keyed digest is stored; the code itself is
 * shown once, in development, and never persisted.
 */

export interface MfaChallengeRecord {
  readonly id: string;
  readonly userId: string;
  readonly purpose: MfaPurpose;
  readonly codeHash: string;
  readonly attempts: number;
  readonly expiresAt: Date;
  readonly consumedAt: Date | null;
}

interface MfaChallengeRow {
  id: string;
  user_id: string;
  purpose: MfaPurpose;
  code_hash: string;
  attempts: number;
  expires_at: Date;
  consumed_at: Date | null;
}

export const MAXIMUM_MFA_ATTEMPTS = 5;

export async function createChallenge(
  db: Queryable,
  input: {
    id: string;
    userId: string;
    purpose: MfaPurpose;
    codeHash: string;
    expiresAt: Date;
  },
): Promise<MfaChallengeRecord> {
  const rows = await query<MfaChallengeRow>(
    db,
    `INSERT INTO mfa_challenges (id, user_id, purpose, code_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, user_id, purpose, code_hash, attempts, expires_at, consumed_at`,
    [input.id, input.userId, input.purpose, input.codeHash, input.expiresAt],
  );

  const row = rows[0];
  if (row === undefined) throw new Error('MFA challenge insert returned no row');
  return toChallengeRecord(row);
}

export async function findChallenge(
  db: Queryable,
  challengeId: string,
): Promise<MfaChallengeRecord | null> {
  const rows = await query<MfaChallengeRow>(
    db,
    `SELECT id, user_id, purpose, code_hash, attempts, expires_at, consumed_at
       FROM mfa_challenges
      WHERE id = $1`,
    [challengeId],
  );
  const row = rows[0];
  return row === undefined ? null : toChallengeRecord(row);
}

/**
 * Counts a wrong attempt. The `attempts < 5` predicate means a challenge can
 * never exceed its own limit, so the CHECK constraint and the application agree.
 */
export async function registerWrongAttempt(db: Queryable, challengeId: string): Promise<number> {
  const rows = await query<{ attempts: number }>(
    db,
    `UPDATE mfa_challenges
        SET attempts = attempts + 1
      WHERE id = $1 AND attempts < $2
      RETURNING attempts`,
    [challengeId, MAXIMUM_MFA_ATTEMPTS],
  );
  return rows[0]?.attempts ?? MAXIMUM_MFA_ATTEMPTS;
}

/**
 * Claims a challenge atomically. Two concurrent MFA submissions can both read
 * the same unconsumed row, but only the UPDATE that actually claims it succeeds.
 */
export async function consumeChallenge(db: Queryable, challengeId: string): Promise<boolean> {
  const result = await db.query(
    `UPDATE mfa_challenges
        SET consumed_at = now()
      WHERE id = $1 AND consumed_at IS NULL
      RETURNING id`,
    [challengeId],
  );
  return (result.rowCount ?? 0) > 0;
}

function toChallengeRecord(row: MfaChallengeRow): MfaChallengeRecord {
  return {
    id: row.id,
    userId: row.user_id,
    purpose: row.purpose,
    codeHash: row.code_hash,
    attempts: row.attempts,
    expiresAt: row.expires_at,
    consumedAt: row.consumed_at,
  };
}
