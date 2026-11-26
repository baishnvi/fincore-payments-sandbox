import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { withTransaction } from '../src/lib/db.js';
import type { EntryDirection, LedgerAccountType } from '../src/modules/ledger/ledger.types.js';
import { pool } from './db.js';

/**
 * Small builders for valid rows. Each factory inserts the minimum a test needs,
 * so a test that fails points at the rule under test rather than at fixture
 * setup.
 */

export interface EntryInput {
  readonly ledgerAccountId: string;
  readonly direction: EntryDirection;
  readonly amount: string;
  readonly currency?: string;
}

export async function createCustomer(
  overrides: { fullName?: string; email?: string } = {},
): Promise<{ id: string; email: string }> {
  const id = randomUUID();
  const email = overrides.email ?? `customer-${id}@example.test`;

  await pool.query('INSERT INTO customers (id, full_name, email) VALUES ($1, $2, $3)', [
    id,
    overrides.fullName ?? 'Test Customer',
    email,
  ]);

  return { id, email };
}

export async function createLedgerAccount(input: {
  type: LedgerAccountType;
  code?: string;
  name?: string;
  currency?: string;
}): Promise<{ id: string; code: string }> {
  const id = randomUUID();
  const code = input.code ?? `ACC.${id.slice(0, 8).toUpperCase()}`;
  const currency = input.currency ?? 'INR';

  await pool.query(
    `INSERT INTO ledger_accounts (id, code, name, type, currency, is_system)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, code, input.name ?? 'Test ledger account', input.type, currency, false],
  );

  return { id, code };
}

export async function createWallet(input: {
  customerId: string;
  ledgerAccountId: string;
  currency?: string;
}): Promise<{ id: string }> {
  const id = randomUUID();

  await pool.query(
    `INSERT INTO accounts (id, customer_id, ledger_account_id, currency)
     VALUES ($1, $2, $3, $4)`,
    [id, input.customerId, input.ledgerAccountId, input.currency ?? 'INR'],
  );

  return { id };
}

export async function createTransaction(
  input: {
    customerId?: string;
    amount?: string;
    currency?: string;
    kind?: string;
    status?: string;
  } = {},
): Promise<{ id: string; reference: string }> {
  const id = randomUUID();
  const reference = `TX-${id.replace(/-/g, '').slice(0, 12).toUpperCase()}`;
  const status = input.status ?? 'pending';
  const posted = status === 'posted' || status === 'settled' || status === 'reversed';

  await pool.query(
    `INSERT INTO transactions (id, reference, kind, status, amount, currency, customer_id, posted_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      id,
      reference,
      input.kind ?? 'transfer',
      status,
      input.amount ?? '100.0000',
      input.currency ?? 'INR',
      input.customerId ?? null,
      posted ? new Date() : null,
    ],
  );

  return { id, reference };
}

/** Inserts entries on an existing client so the caller controls the transaction boundary. */
export async function insertEntries(
  client: PoolClient,
  transactionId: string,
  entries: readonly EntryInput[],
): Promise<void> {
  for (const entry of entries) {
    await client.query(
      `INSERT INTO ledger_entries (transaction_id, ledger_account_id, direction, amount, currency)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        transactionId,
        entry.ledgerAccountId,
        entry.direction,
        entry.amount,
        entry.currency ?? 'INR',
      ],
    );
  }
}

/** Posts one debit and one credit line in a single database transaction. */
export async function postBalanced(
  transactionId: string,
  debitAccountId: string,
  creditAccountId: string,
  amount: string,
  currency = 'INR',
): Promise<void> {
  await withTransaction(pool, async (client) => {
    await insertEntries(client, transactionId, [
      { ledgerAccountId: debitAccountId, direction: 'debit', amount, currency },
      { ledgerAccountId: creditAccountId, direction: 'credit', amount, currency },
    ]);
  });
}

export async function markPosted(transactionId: string): Promise<void> {
  await pool.query(`UPDATE transactions SET status = 'posted', posted_at = now() WHERE id = $1`, [
    transactionId,
  ]);
}

/** Convenience: a funded wallet with a matching liability ledger account. */
export async function createFundedWallet(amount = '1000.0000'): Promise<{
  customerId: string;
  walletAccountId: string;
  walletLedgerAccountId: string;
  cashLedgerAccountId: string;
  transactionId: string;
}> {
  const customer = await createCustomer();
  const walletLedger = await createLedgerAccount({ type: 'liability' });
  const cash = await createLedgerAccount({ type: 'asset' });
  const wallet = await createWallet({
    customerId: customer.id,
    ledgerAccountId: walletLedger.id,
  });
  const transaction = await createTransaction({ customerId: customer.id, amount });
  await postBalanced(transaction.id, cash.id, walletLedger.id, amount);
  await markPosted(transaction.id);

  return {
    customerId: customer.id,
    walletAccountId: wallet.id,
    walletLedgerAccountId: walletLedger.id,
    cashLedgerAccountId: cash.id,
    transactionId: transaction.id,
  };
}
