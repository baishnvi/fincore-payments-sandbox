import { query } from '../../lib/db.js';
import type { Queryable } from '../../lib/db.js';

export interface BeneficiaryRecord {
  readonly id: string;
  readonly customerId: string;
  readonly label: string;
  readonly accountNumberLast4: string;
  readonly bankCode: string;
  readonly currency: string;
  readonly status: string;
}

interface BeneficiaryRow {
  id: string;
  customer_id: string;
  label: string;
  account_number_last4: string;
  bank_code: string;
  currency: string;
  status: string;
}

export async function listBeneficiaries(
  db: Queryable,
  customerId: string,
): Promise<BeneficiaryRecord[]> {
  const rows = await query<BeneficiaryRow>(
    db,
    `SELECT id, customer_id, label, account_number_last4, bank_code, currency, status
       FROM beneficiaries
      WHERE customer_id = $1
      ORDER BY created_at, id`,
    [customerId],
  );
  return rows.map(toRecord);
}

export async function createBeneficiary(
  db: Queryable,
  input: {
    customerId: string;
    label: string;
    accountNumberLast4: string;
    bankCode: string;
    currency: string;
  },
): Promise<BeneficiaryRecord> {
  const rows = await query<BeneficiaryRow>(
    db,
    `INSERT INTO beneficiaries
       (customer_id, label, account_number_last4, bank_code, currency)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, customer_id, label, account_number_last4, bank_code, currency, status`,
    [input.customerId, input.label, input.accountNumberLast4, input.bankCode, input.currency],
  );
  const row = rows[0];
  if (row === undefined) throw new Error('beneficiary insert returned no row');
  return toRecord(row);
}

export async function findBeneficiary(
  db: Queryable,
  id: string,
  customerId: string,
): Promise<BeneficiaryRecord | null> {
  const rows = await query<BeneficiaryRow>(
    db,
    `SELECT id, customer_id, label, account_number_last4, bank_code, currency, status
       FROM beneficiaries
      WHERE id = $1 AND customer_id = $2`,
    [id, customerId],
  );
  const row = rows[0];
  return row === undefined ? null : toRecord(row);
}

function toRecord(row: BeneficiaryRow): BeneficiaryRecord {
  return {
    id: row.id,
    customerId: row.customer_id,
    label: row.label,
    accountNumberLast4: row.account_number_last4,
    bankCode: row.bank_code,
    currency: row.currency,
    status: row.status,
  };
}
