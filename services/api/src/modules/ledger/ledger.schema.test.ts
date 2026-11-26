import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { withTransaction } from '../../lib/db.js';
import { closePool, expectDbError, pool, truncateAll } from '../../../test/db.js';
import {
  createCustomer,
  createFundedWallet,
  createLedgerAccount,
  createTransaction,
  createWallet,
  insertEntries,
} from '../../../test/factories.js';
import {
  findInvariantViolations,
  getAccountBalance,
  getTrialBalance,
  getWalletBalance,
  listEntriesForTransaction,
} from './ledger.repo.js';

/**
 * Assessment 03 - the database enforces the accounting rules.
 *
 * Each test states one rule from the brief and proves the database refuses to
 * break it, even when the caller is a direct SQL statement that never went
 * through the application.
 */

afterAll(closePool);
beforeEach(truncateAll);

describe('double-entry posting', () => {
  it('stores a balanced transaction and exposes it as balances', async () => {
    const { walletAccountId, walletLedgerAccountId } = await createFundedWallet('5000.0000');

    const walletBalance = await getWalletBalance(pool, walletAccountId);
    expect(walletBalance).toMatchObject({
      currency: 'INR',
      ledgerBalance: '5000.0000',
      heldAmount: '0.0000',
      availableBalance: '5000.0000',
    });

    const ledgerBalance = await getAccountBalance(pool, walletLedgerAccountId);
    expect(ledgerBalance?.credit_total).toBe('5000.0000');
    expect(ledgerBalance?.net_debit).toBe('-5000.0000');

    expect(await getTrialBalance(pool)).toEqual([
      { currency: 'INR', total_debits: '5000.0000', total_credits: '5000.0000' },
    ]);
    expect(await findInvariantViolations(pool)).toEqual([]);
  });

  it('rejects a posting whose debits and credits differ', async () => {
    const cash = await createLedgerAccount({ type: 'asset' });
    const wallet = await createLedgerAccount({ type: 'liability' });
    const transaction = await createTransaction({ amount: '100.0000' });

    const posting = withTransaction(pool, async (client) => {
      await insertEntries(client, transaction.id, [
        { ledgerAccountId: cash.id, direction: 'debit', amount: '100.0000' },
        { ledgerAccountId: wallet.id, direction: 'credit', amount: '99.9999' },
      ]);
    });

    const error = await expectDbError(posting, '23514');
    expect(error.message).toMatch(/UNBALANCED_TRANSACTION/);
    expect(await listEntriesForTransaction(pool, transaction.id)).toHaveLength(0);
  });

  it('rejects a one-sided posting', async () => {
    const cash = await createLedgerAccount({ type: 'asset' });
    const transaction = await createTransaction({ amount: '100.0000' });

    const posting = withTransaction(pool, async (client) => {
      await insertEntries(client, transaction.id, [
        { ledgerAccountId: cash.id, direction: 'debit', amount: '100.0000' },
      ]);
    });

    await expect(posting).rejects.toThrow(/UNBALANCED_TRANSACTION/);
  });

  it('defers the balance check until COMMIT', async () => {
    const cash = await createLedgerAccount({ type: 'asset' });
    const wallet = await createLedgerAccount({ type: 'liability' });
    const transaction = await createTransaction({ amount: '100.0000' });

    const posting = withTransaction(pool, async (client) => {
      await insertEntries(client, transaction.id, [
        { ledgerAccountId: cash.id, direction: 'debit', amount: '100.0000' },
        { ledgerAccountId: wallet.id, direction: 'credit', amount: '90.0000' },
      ]);

      const inside = await client.query<{ count: string }>(
        'SELECT count(*) AS count FROM ledger_entries WHERE transaction_id = $1',
        [transaction.id],
      );
      // Both lines exist and no error has been raised yet: the check is deferred.
      expect(inside.rows[0]?.count).toBe('2');
    });

    await expect(posting).rejects.toThrow(/UNBALANCED_TRANSACTION/);
  });
});

describe('immutability', () => {
  it('refuses to update a ledger entry', async () => {
    const { transactionId } = await createFundedWallet();

    const update = pool.query('UPDATE ledger_entries SET amount = 1 WHERE transaction_id = $1', [
      transactionId,
    ]);

    const error = await expectDbError(update, '23514');
    expect(error.message).toMatch(/IMMUTABLE_TABLE: ledger_entries is append-only/);
  });

  it('refuses to delete a ledger entry', async () => {
    const { transactionId } = await createFundedWallet();

    const error = await expectDbError(
      pool.query('DELETE FROM ledger_entries WHERE transaction_id = $1', [transactionId]),
      '23514',
    );
    expect(error.message).toMatch(/append-only/);
  });

  it('keeps the audit trail append-only', async () => {
    await pool.query(
      `INSERT INTO audit_log (actor_role, action, entity_type, entity_id)
       VALUES ('ops', 'wallet.freeze', 'account', 'abc')`,
    );

    const error = await expectDbError(
      pool.query("UPDATE audit_log SET action = 'tampered'"),
      '23514',
    );
    expect(error.message).toMatch(/audit_log is append-only/);
  });
});

describe('money precision and validity', () => {
  it('rejects amounts with more than four decimal places instead of rounding', async () => {
    const error = await expectDbError(createTransaction({ amount: '10.00005' }), '23514');
    expect(error.message).toMatch(/positive_money/);
  });

  it('rejects zero and negative amounts', async () => {
    await expectDbError(createTransaction({ amount: '0' }), '23514');
    await expectDbError(createTransaction({ amount: '-5' }), '23514');
  });

  it('rejects an entry that references an unknown ledger account', async () => {
    const transaction = await createTransaction({ amount: '10.0000' });

    const posting = withTransaction(pool, async (client) => {
      await insertEntries(client, transaction.id, [
        {
          ledgerAccountId: '00000000-0000-4000-8000-000000000000',
          direction: 'debit',
          amount: '10.0000',
        },
      ]);
    });

    await expectDbError(posting, '23503');
  });

  it('rejects an entry whose currency differs from its transaction', async () => {
    const usdAccount = await createLedgerAccount({ type: 'asset', currency: 'USD' });
    const transaction = await createTransaction({ amount: '10.0000', currency: 'INR' });

    const posting = withTransaction(pool, async (client) => {
      await insertEntries(client, transaction.id, [
        { ledgerAccountId: usdAccount.id, direction: 'debit', amount: '10.0000', currency: 'USD' },
      ]);
    });

    await expectDbError(posting, '23503');
  });

  it('requires a posting time exactly when the transaction is posted', async () => {
    const customer = await createCustomer();
    const wallet = await createLedgerAccount({ type: 'liability' });
    await createWallet({ customerId: customer.id, ledgerAccountId: wallet.id });

    const error = await expectDbError(
      pool.query(
        `INSERT INTO transactions (reference, kind, status, amount, currency)
         VALUES ('TX-NO-POSTED-AT', 'deposit', 'posted', 10, 'INR')`,
      ),
      '23514',
    );
    expect(error.message).toMatch(/transactions_posted_at_matches_status/);
  });
});

describe('transaction state machine', () => {
  it('rejects an illegal jump from pending to settled', async () => {
    const transaction = await createTransaction();

    const error = await expectDbError(
      pool.query(`UPDATE transactions SET status = 'settled', posted_at = now() WHERE id = $1`, [
        transaction.id,
      ]),
      '23514',
    );
    expect(error.message).toMatch(/INVALID_STATUS_TRANSITION: pending -> settled/);
  });

  it('allows pending -> posted -> settled and then refuses to reopen', async () => {
    const { transactionId } = await createFundedWallet();
    expect(transactionId).toBeDefined();

    await pool.query(`UPDATE transactions SET status = 'settled' WHERE id = $1`, [transactionId]);

    const error = await expectDbError(
      pool.query(`UPDATE transactions SET status = 'pending', posted_at = NULL WHERE id = $1`, [
        transactionId,
      ]),
      '23514',
    );
    expect(error.message).toMatch(/INVALID_STATUS_TRANSITION/);
  });

  it('refuses to reopen a posted transaction', async () => {
    const transaction = await createTransaction({ status: 'posted' });

    const error = await expectDbError(
      pool.query('UPDATE transactions SET status = $2 WHERE id = $1', [transaction.id, 'pending']),
      '23514',
    );
    expect(error.message).toMatch(/INVALID_STATUS_TRANSITION/);
  });
});

describe('unique business references', () => {
  it('rejects a duplicate transaction reference', async () => {
    const first = await createTransaction();

    const error = await expectDbError(
      pool.query(
        `INSERT INTO transactions (reference, kind, amount, currency)
         VALUES ($1, 'transfer', 10, 'INR')`,
        [first.reference],
      ),
      '23505',
    );
    expect(error.message).toMatch(/transactions_reference_key/);
  });

  it('rejects the same provider settlement twice', async () => {
    const insert = (): Promise<unknown> =>
      pool.query(
        `INSERT INTO settlements (provider, provider_settlement_id, amount, currency, settled_at)
         VALUES ('sandbox-pay', 'set_001', 100, 'INR', now())`,
      );

    await insert();
    const error = await expectDbError(insert(), '23505');
    expect(error.message).toMatch(/settlements_provider_reference_unique/);
  });
});

describe('holds', () => {
  it('rejects a hold that expires before it is created', async () => {
    const { walletAccountId } = await createFundedWallet();

    const error = await expectDbError(
      pool.query(
        `INSERT INTO holds (account_id, amount, currency, expires_at, created_at)
         VALUES ($1, 100, 'INR', now() - interval '1 hour', now())`,
        [walletAccountId],
      ),
      '23514',
    );
    expect(error.message).toMatch(/holds_expiry_after_creation/);
  });

  it('reduces available balance without touching the ledger', async () => {
    const { walletAccountId, walletLedgerAccountId } = await createFundedWallet('1000.0000');

    await pool.query(
      `INSERT INTO holds (account_id, amount, currency, expires_at)
       VALUES ($1, 250.0000, 'INR', now() + interval '30 minutes')`,
      [walletAccountId],
    );

    const balance = await getWalletBalance(pool, walletAccountId);
    expect(balance?.ledgerBalance).toBe('1000.0000');
    expect(balance?.heldAmount).toBe('250.0000');
    expect(balance?.availableBalance).toBe('750.0000');

    const ledgerBalance = await getAccountBalance(pool, walletLedgerAccountId);
    expect(ledgerBalance?.credit_total).toBe('1000.0000');
  });
});

describe('read models', () => {
  it('reports no violations for every posted transaction in the system', async () => {
    await createFundedWallet('100.0000');
    await createFundedWallet('250.5000');

    expect(await findInvariantViolations(pool)).toEqual([]);

    const trial = await getTrialBalance(pool);
    expect(trial).toHaveLength(1);
    expect(trial[0]?.total_debits).toBe(trial[0]?.total_credits);
  });

  it('lists both sides of a posting in insertion order', async () => {
    const { transactionId } = await createFundedWallet('42.0000');

    const entries = await listEntriesForTransaction(pool, transactionId);
    expect(entries.map((entry) => entry.direction)).toEqual(['debit', 'credit']);
    expect(entries.map((entry) => entry.amount)).toEqual(['42.0000', '42.0000']);
  });

  it('marks a funded wallet transaction as posted', async () => {
    const { transactionId } = await createFundedWallet();
    const result = await pool.query<{ status: string }>(
      'SELECT status FROM transactions WHERE id = $1',
      [transactionId],
    );
    expect(result.rows[0]?.status).toBe('posted');
  });
});
