import { query } from '../../lib/db.js';
import type { Queryable } from '../../lib/db.js';
import { toDbAmount } from '../../lib/money-db.js';
import type { Money } from '@fincore/shared';

export interface SettlementRecord {
  readonly id: string;
  readonly provider: string;
  readonly providerSettlementId: string;
  readonly amount: string;
  readonly currency: string;
  readonly status: string;
  readonly settledAt: Date;
}

export async function listSettlements(
  db: Queryable,
  provider: string | null,
): Promise<SettlementRecord[]> {
  const rows = await query<{
    id: string;
    provider: string;
    provider_settlement_id: string;
    amount: string;
    currency: string;
    status: string;
    settled_at: Date;
  }>(
    db,
    `SELECT id, provider, provider_settlement_id, amount, currency, status, settled_at
       FROM settlements
      WHERE ($1::text IS NULL OR provider = $1)
      ORDER BY settled_at DESC
      LIMIT 200`,
    [provider],
  );
  return rows.map((row) => ({
    id: row.id,
    provider: row.provider,
    providerSettlementId: row.provider_settlement_id,
    amount: row.amount,
    currency: row.currency,
    status: row.status,
    settledAt: row.settled_at,
  }));
}

export async function createSettlement(
  db: Queryable,
  input: {
    provider: string;
    providerSettlementId: string;
    amount: Money;
    settledAt: Date;
  },
): Promise<SettlementRecord> {
  const rows = await query<{
    id: string;
    provider: string;
    provider_settlement_id: string;
    amount: string;
    currency: string;
    status: string;
    settled_at: Date;
  }>(
    db,
    `INSERT INTO settlements (provider, provider_settlement_id, amount, currency, settled_at)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, provider, provider_settlement_id, amount, currency, status, settled_at`,
    [
      input.provider,
      input.providerSettlementId,
      toDbAmount(input.amount),
      input.amount.currency,
      input.settledAt,
    ],
  );
  const row = rows[0];
  if (row === undefined) throw new Error('settlement insert returned no row');
  return {
    id: row.id,
    provider: row.provider,
    providerSettlementId: row.provider_settlement_id,
    amount: row.amount,
    currency: row.currency,
    status: row.status,
    settledAt: row.settled_at,
  };
}

export interface ReconciliationResult {
  readonly matched: string[];
  readonly mismatched: string[];
  readonly matchedCount: number;
  readonly mismatchedCount: number;
}

/** Compares provider settlements with posted transactions by exact amount. */
export async function reconcileProvider(
  db: Queryable,
  input: { provider: string; periodStart: Date; periodEnd: Date },
): Promise<ReconciliationResult> {
  const rows = await query<{
    id: string;
    reference: string;
    settlement_amount: string;
    transaction_amount: string;
  }>(
    db,
    `SELECT s.id::text,
            t.reference,
            s.amount::text AS settlement_amount,
            t.amount::text AS transaction_amount
       FROM settlements s
       JOIN transactions t
         ON t.reference = s.provider_settlement_id
        AND t.currency = s.currency
        AND t.amount = s.amount
      WHERE s.provider = $1
        AND s.settled_at >= $2
        AND s.settled_at < $3`,
    [input.provider, input.periodStart, input.periodEnd],
  );

  const all = await query<{ id: string; provider_settlement_id: string }>(
    db,
    `SELECT id::text, provider_settlement_id
       FROM settlements
      WHERE provider = $1 AND settled_at >= $2 AND settled_at < $3`,
    [input.provider, input.periodStart, input.periodEnd],
  );

  const matchedIds = new Set(rows.map((row) => row.id));
  const matched = rows.map((row) => row.reference);
  const mismatched = all
    .filter((row) => !matchedIds.has(row.id))
    .map((row) => row.provider_settlement_id);

  await query(
    db,
    `INSERT INTO reconciliation_runs
       (provider, period_start, period_end, matched_count, mismatched_count)
     VALUES ($1, $2, $3, $4, $5)`,
    [input.provider, input.periodStart, input.periodEnd, matched.length, mismatched.length],
  );

  return {
    matched,
    mismatched,
    matchedCount: matched.length,
    mismatchedCount: mismatched.length,
  };
}
