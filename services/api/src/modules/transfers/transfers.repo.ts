import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { query } from '../../lib/db.js';
import type { Queryable } from '../../lib/db.js';
import { toDbAmount } from '../../lib/money-db.js';
import type { Money } from '@fincore/shared';

/** Row locks and write helpers used by the transfer service. */

export interface LockedWallet {
  readonly id: string;
  readonly customerId: string;
  readonly currency: string;
  readonly ledgerAccountId: string;
  readonly status: string;
  readonly version: number;
  readonly availableBalance: string;
}

interface LockedWalletRow {
  id: string;
  customer_id: string;
  currency: string;
  ledger_account_id: string;
  status: string;
  version: number;
  available_balance: string;
}

export async function lockWallet(
  client: PoolClient,
  accountId: string,
): Promise<LockedWallet | null> {
  const rows = await query<LockedWalletRow>(
    client,
    `SELECT a.id,
            a.customer_id,
            a.currency,
            a.ledger_account_id,
            a.status,
            b.version,
            b.available_balance
       FROM accounts a
       JOIN account_available_balances b ON b.account_id = a.id
      WHERE a.id = $1
        FOR UPDATE OF a`,
    [accountId],
  );
  const row = rows[0];
  if (row === undefined) return null;
  return {
    id: row.id,
    customerId: row.customer_id,
    currency: row.currency,
    ledgerAccountId: row.ledger_account_id,
    status: row.status,
    version: row.version,
    availableBalance: row.available_balance,
  };
}

export interface IdempotencyRow {
  readonly status: 'in_progress' | 'completed' | 'failed';
  readonly requestHash: string;
  readonly response: unknown;
  readonly errorCode: string | null;
}

interface IdempotencyDbRow {
  status: 'in_progress' | 'completed' | 'failed';
  request_hash: string;
  response: unknown;
  error_code: string | null;
}

/** Claims a key atomically. Returns null when this caller owns the key. */
export async function claimIdempotency(
  client: PoolClient,
  input: { scope: string; userId: string; key: string; requestHash: string },
): Promise<IdempotencyRow | null> {
  const inserted = await query<{ request_hash: string }>(
    client,
    `INSERT INTO idempotency_keys (scope, user_id, key, request_hash)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING
     RETURNING request_hash`,
    [input.scope, input.userId, input.key, input.requestHash],
  );
  if (inserted.length > 0) return null;

  const rows = await query<IdempotencyDbRow>(
    client,
    `SELECT status, request_hash, response, error_code
       FROM idempotency_keys
      WHERE scope = $1 AND user_id = $2 AND key = $3`,
    [input.scope, input.userId, input.key],
  );
  const row = rows[0];
  if (row === undefined) throw new Error('idempotency key disappeared after conflict');
  return {
    status: row.status,
    requestHash: row.request_hash,
    response: row.response,
    errorCode: row.error_code,
  };
}

export async function completeIdempotency(
  client: PoolClient,
  input: { scope: string; userId: string; key: string; response: unknown },
): Promise<void> {
  await query(
    client,
    `UPDATE idempotency_keys
        SET status = 'completed', response = $4::jsonb, completed_at = now()
      WHERE scope = $1 AND user_id = $2 AND key = $3`,
    [input.scope, input.userId, input.key, JSON.stringify(input.response)],
  );
}

export interface PostedTransfer {
  readonly id: string;
  readonly reference: string;
  readonly ledgerBalance: string;
}

export async function postTransfer(
  client: PoolClient,
  input: {
    customerId: string;
    currency: string;
    amount: Money;
    kind: 'transfer' | 'withdrawal';
    description: string | null;
    debitLedgerAccountId: string;
    creditLedgerAccountId: string;
    metadata: Record<string, unknown>;
  },
): Promise<PostedTransfer> {
  const created = await createTransactionRow(client, input);
  await insertPosting(
    client,
    created.id,
    input.debitLedgerAccountId,
    input.creditLedgerAccountId,
    input.amount,
  );
  return {
    id: created.id,
    reference: created.reference,
    ledgerBalance: toDbAmount(input.amount),
  };
}

async function createTransactionRow(
  client: PoolClient,
  input: {
    customerId: string;
    currency: string;
    amount: Money;
    kind: 'transfer' | 'withdrawal';
    description: string | null;
    metadata: Record<string, unknown>;
  },
): Promise<{ id: string; reference: string }> {
  const id = randomUUID();
  const reference = `TR-${id.replace(/-/g, '').slice(0, 18).toUpperCase()}`;
  await query(
    client,
    `INSERT INTO transactions
       (id, reference, kind, status, amount, currency, customer_id, description, metadata, posted_at)
     VALUES ($1, $2, $3, 'posted', $4, $5, $6, $7, $8::jsonb, now())`,
    [
      id,
      reference,
      input.kind,
      toDbAmount(input.amount),
      input.currency,
      input.customerId,
      input.description,
      JSON.stringify(input.metadata),
    ],
  );
  return { id, reference };
}

async function insertPosting(
  client: PoolClient,
  transactionId: string,
  debitLedgerAccountId: string,
  creditLedgerAccountId: string,
  amount: Money,
): Promise<void> {
  await query(
    client,
    `INSERT INTO ledger_entries (transaction_id, ledger_account_id, direction, amount, currency)
     VALUES ($1, $2, 'debit', $3, $4),
            ($1, $5, 'credit', $3, $4)`,
    [
      transactionId,
      debitLedgerAccountId,
      toDbAmount(amount),
      amount.currency,
      creditLedgerAccountId,
    ],
  );
}

export async function bumpVersions(
  client: PoolClient,
  accountIds: readonly string[],
): Promise<void> {
  if (accountIds.length === 0) return;
  await query(client, 'UPDATE accounts SET version = version + 1 WHERE id = ANY($1::uuid[])', [
    accountIds,
  ]);
}

export async function findSystemAccount(
  db: Queryable,
  code: string,
  currency: string,
): Promise<{ id: string } | null> {
  const rows = await query<{ id: string }>(
    db,
    'SELECT id FROM ledger_accounts WHERE code = $1 AND currency = $2 AND is_system',
    [code, currency],
  );
  return rows[0] ?? null;
}
