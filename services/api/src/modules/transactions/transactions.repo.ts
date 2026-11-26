import { query } from '../../lib/db.js';
import type { Queryable } from '../../lib/db.js';

/**
 * Transaction read model and confirmation.
 *
 * Full transaction creation lives in Assessment 07; here we only expose the
 * confirmation flow that Assessment 04 requires, plus the lookup it needs.
 */

export interface TransactionRecord {
  readonly id: string;
  readonly reference: string;
  readonly status: string;
  readonly amount: string;
  readonly currency: string;
  readonly confirmedAt: Date | null;
  readonly confirmedBy: string | null;
}

interface TransactionRow {
  id: string;
  reference: string;
  status: string;
  amount: string;
  currency: string;
  confirmed_at: Date | null;
  confirmed_by: string | null;
}

const TRANSACTION_COLUMNS = `
  id, reference, status, amount, currency, confirmed_at, confirmed_by
`;

export async function findTransactionById(
  db: Queryable,
  transactionId: string,
): Promise<TransactionRecord | null> {
  const rows = await query<TransactionRow>(
    db,
    `SELECT ${TRANSACTION_COLUMNS} FROM transactions WHERE id = $1`,
    [transactionId],
  );
  const row = rows[0];
  return row === undefined ? null : toRecord(row);
}

export async function confirmTransaction(
  db: Queryable,
  transactionId: string,
  userId: string,
): Promise<TransactionRecord | null> {
  const rows = await query<TransactionRow>(
    db,
    `UPDATE transactions
        SET confirmed_at = now(),
            confirmed_by = $2
      WHERE id = $1
        AND confirmed_at IS NULL
        AND status = 'pending'
      RETURNING ${TRANSACTION_COLUMNS}`,
    [transactionId, userId],
  );
  const row = rows[0];
  return row === undefined ? null : toRecord(row);
}

export interface TransactionDetail extends TransactionRecord {
  readonly kind: string;
  readonly customerId: string | null;
  readonly description: string | null;
  /** Direction from the owning customer's point of view, for the browser list. */
  readonly direction: 'debit' | 'credit';
  readonly createdAt: Date;
  readonly postedAt: Date | null;
}

interface DetailRow extends TransactionRow {
  kind: string;
  customer_id: string | null;
  description: string | null;
  direction: 'debit' | 'credit';
  created_at: Date;
  posted_at: Date | null;
}

/**
 * The ledger has one entry per side of a posting. For the customer-facing list
 * we only need the side that touches one of their wallets; when the transaction
 * is not linked to a customer (system activity) the kind is a safe fallback.
 */
const DETAIL_SELECT = `
  t.id, t.reference, t.status, t.amount, t.currency, t.confirmed_at, t.confirmed_by,
  t.kind, t.customer_id, t.description, t.created_at, t.posted_at,
  COALESCE((
    SELECT e.direction::text
      FROM ledger_entries e
      JOIN accounts a ON a.ledger_account_id = e.ledger_account_id
     WHERE e.transaction_id = t.id
       AND a.customer_id = t.customer_id
     ORDER BY e.id
     LIMIT 1
  ), CASE WHEN t.kind = 'deposit' THEN 'credit' ELSE 'debit' END) AS direction
`;

export async function listTransactions(
  db: Queryable,
  customerId: string | null,
): Promise<TransactionDetail[]> {
  const rows = await query<DetailRow>(
    db,
    `SELECT ${DETAIL_SELECT}
       FROM transactions t
      WHERE ($1::uuid IS NULL OR t.customer_id = $1)
      ORDER BY t.created_at DESC, t.id DESC
      LIMIT 200`,
    [customerId],
  );
  return rows.map(toDetail);
}

export async function findTransactionDetail(
  db: Queryable,
  transactionId: string,
): Promise<TransactionDetail | null> {
  const rows = await query<DetailRow>(
    db,
    `SELECT ${DETAIL_SELECT}
       FROM transactions t
      WHERE t.id = $1`,
    [transactionId],
  );
  const row = rows[0];
  return row === undefined ? null : toDetail(row);
}

export interface StatementLine {
  readonly id: string;
  readonly reference: string;
  readonly direction: string;
  readonly amount: string;
  readonly balance: string;
  readonly description: string | null;
  readonly createdAt: Date;
}

export async function getAccountStatement(
  db: Queryable,
  accountId: string,
): Promise<StatementLine[]> {
  const rows = await query<{
    id: string;
    reference: string;
    direction: string;
    amount: string;
    balance: string;
    description: string | null;
    created_at: Date;
  }>(
    db,
    `SELECT e.id::text,
            t.reference,
            e.direction,
            e.amount,
            (SUM(CASE WHEN e.direction = 'credit' THEN e.amount ELSE -e.amount END)
               OVER (ORDER BY e.id))::numeric(20, 4) AS balance,
            t.description,
            e.created_at
       FROM ledger_entries e
       JOIN transactions t ON t.id = e.transaction_id
       JOIN accounts a ON a.ledger_account_id = e.ledger_account_id
      WHERE a.id = $1
      ORDER BY e.id`,
    [accountId],
  );

  return rows.map((row) => ({
    id: row.id,
    reference: row.reference,
    direction: row.direction,
    amount: row.amount,
    balance: row.balance,
    description: row.description,
    createdAt: row.created_at,
  }));
}

function toDetail(row: DetailRow): TransactionDetail {
  return {
    ...toRecord(row),
    kind: row.kind,
    customerId: row.customer_id,
    description: row.description,
    direction: row.direction,
    createdAt: row.created_at,
    postedAt: row.posted_at,
  };
}

function toRecord(row: TransactionRow): TransactionRecord {
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    amount: row.amount,
    currency: row.currency,
    confirmedAt: row.confirmed_at,
    confirmedBy: row.confirmed_by,
  };
}
