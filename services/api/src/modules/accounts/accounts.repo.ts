import { query } from '../../lib/db.js';
import type { Queryable } from '../../lib/db.js';

/** Customer-facing wallet read model, including the money reserved by holds. */
export interface AccountRecord {
  readonly id: string;
  readonly customerId: string;
  readonly ledgerAccountId: string;
  readonly currency: string;
  readonly label: string;
  /** Front-end display name; the label is the customer-facing wallet name. */
  readonly name: string;
  /** Only a short suffix is ever shown in a browser. */
  readonly maskedNumber: string;
  readonly status: string;
  readonly version: number;
  readonly ledgerBalance: string;
  readonly heldAmount: string;
  readonly availableBalance: string;
  /** Spendable money as a canonical decimal string, for the typed browser client. */
  readonly balance: string;
}

interface AccountRow {
  id: string;
  customer_id: string;
  ledger_account_id: string;
  currency: string;
  label: string;
  status: string;
  version: number;
  ledger_balance: string;
  held_amount: string;
  available_balance: string;
}

export async function listAccounts(
  db: Queryable,
  customerId: string | null,
): Promise<AccountRecord[]> {
  const rows = await query<AccountRow>(
    db,
    `SELECT a.id,
            a.customer_id,
            a.ledger_account_id,
            a.currency,
            a.label,
            a.status,
            b.version,
            b.ledger_balance,
            b.held_amount,
            b.available_balance
       FROM accounts a
       JOIN account_available_balances b ON b.account_id = a.id
      WHERE ($1::uuid IS NULL OR a.customer_id = $1)
      ORDER BY a.created_at, a.id`,
    [customerId],
  );
  return rows.map(toRecord);
}

export async function findAccount(db: Queryable, accountId: string): Promise<AccountRecord | null> {
  const rows = await query<AccountRow>(
    db,
    `SELECT a.id,
            a.customer_id,
            a.ledger_account_id,
            a.currency,
            a.label,
            a.status,
            b.version,
            b.ledger_balance,
            b.held_amount,
            b.available_balance
       FROM accounts a
       JOIN account_available_balances b ON b.account_id = a.id
      WHERE a.id = $1`,
    [accountId],
  );
  const row = rows[0];
  return row === undefined ? null : toRecord(row);
}

function toRecord(row: AccountRow): AccountRecord {
  return {
    id: row.id,
    customerId: row.customer_id,
    ledgerAccountId: row.ledger_account_id,
    currency: row.currency,
    label: row.label,
    name: row.label,
    maskedNumber: `••••${row.id.replace(/-/g, '').slice(-4)}`,
    status: row.status,
    version: row.version,
    ledgerBalance: row.ledger_balance,
    heldAmount: row.held_amount,
    availableBalance: row.available_balance,
    balance: row.available_balance,
  };
}
