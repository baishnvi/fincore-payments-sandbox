import { query } from '../../lib/db.js';
import type { Queryable } from '../../lib/db.js';
import type {
  AccountBalanceRow,
  LedgerEntryRow,
  LedgerViolationRow,
  TrialBalanceRow,
  WalletBalance,
} from './ledger.types.js';

/**
 * Read-only queries over the ledger.
 *
 * Assessment 03 owns this file: it proves the database can answer the questions
 * the business will ask (what is my balance, what moved, is the book balanced)
 * without any application-side arithmetic.
 */

export async function getAccountBalance(
  db: Queryable,
  ledgerAccountId: string,
): Promise<AccountBalanceRow | null> {
  const rows = await query<AccountBalanceRow>(
    db,
    `SELECT ledger_account_id, code, name, type, currency, debit_total, credit_total, net_debit
       FROM account_balances
      WHERE ledger_account_id = $1`,
    [ledgerAccountId],
  );
  return rows[0] ?? null;
}

/**
 * Wallet balance for a customer-facing account, including money reserved by
 * active holds. A hold is not a ledger entry: it only reduces what can be spent.
 */
export async function getWalletBalance(
  db: Queryable,
  accountId: string,
): Promise<WalletBalance | null> {
  const rows = await query<{
    account_id: string;
    currency: string;
    ledger_balance: string;
    held_amount: string;
    available_balance: string;
  }>(
    db,
    `SELECT a.id AS account_id,
            a.currency,
            COALESCE(b.credit_total - b.debit_total, 0)::numeric(20, 4) AS ledger_balance,
            COALESCE(h.held_amount, 0)::numeric(20, 4)                 AS held_amount,
            (COALESCE(b.credit_total - b.debit_total, 0)
             - COALESCE(h.held_amount, 0))::numeric(20, 4)             AS available_balance
       FROM accounts a
       LEFT JOIN account_balances b ON b.ledger_account_id = a.ledger_account_id
       LEFT JOIN (
         SELECT account_id, SUM(amount) AS held_amount
           FROM holds
          WHERE status = 'active' AND expires_at > now()
          GROUP BY account_id
       ) h ON h.account_id = a.id
      WHERE a.id = $1`,
    [accountId],
  );

  const row = rows[0];
  if (row === undefined) return null;

  return {
    accountId: row.account_id,
    currency: row.currency,
    ledgerBalance: row.ledger_balance,
    heldAmount: row.held_amount,
    availableBalance: row.available_balance,
  };
}

export async function listEntriesForTransaction(
  db: Queryable,
  transactionId: string,
): Promise<LedgerEntryRow[]> {
  return query<LedgerEntryRow>(
    db,
    `SELECT id, transaction_id, ledger_account_id, direction, amount, currency, created_at
       FROM ledger_entries
      WHERE transaction_id = $1
      ORDER BY id`,
    [transactionId],
  );
}

/** Should always be empty. Used by tests and by the reconciliation job. */
export async function findInvariantViolations(db: Queryable): Promise<LedgerViolationRow[]> {
  return query<LedgerViolationRow>(
    db,
    `SELECT transaction_id, reference, debit_total, credit_total
       FROM ledger_invariant_violations`,
  );
}

/** System-wide proof that the books balance, grouped by currency. */
export async function getTrialBalance(db: Queryable): Promise<TrialBalanceRow[]> {
  return query<TrialBalanceRow>(
    db,
    `SELECT currency,
            SUM(debit_total)::numeric(20, 4)  AS total_debits,
            SUM(credit_total)::numeric(20, 4) AS total_credits
       FROM account_balances
      GROUP BY currency
      ORDER BY currency`,
  );
}
