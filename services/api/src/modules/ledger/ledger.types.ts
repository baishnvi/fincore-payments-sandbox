/**
 * Types for the ledger read model.
 *
 * PostgreSQL returns NUMERIC and BIGINT as strings so no precision is lost on
 * the way into JavaScript. Those strings are converted to `Money` at the edge
 * of the system (API responses), never with parseFloat.
 */

export type LedgerAccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
export type EntryDirection = 'debit' | 'credit';

export interface AccountBalanceRow {
  readonly ledger_account_id: string;
  readonly code: string;
  readonly name: string;
  readonly type: LedgerAccountType;
  readonly currency: string;
  readonly debit_total: string;
  readonly credit_total: string;
  readonly net_debit: string;
}

export interface LedgerEntryRow {
  readonly id: string;
  readonly transaction_id: string;
  readonly ledger_account_id: string;
  readonly direction: EntryDirection;
  readonly amount: string;
  readonly currency: string;
  readonly created_at: Date;
}

export interface LedgerViolationRow {
  readonly transaction_id: string;
  readonly reference: string;
  readonly debit_total: string;
  readonly credit_total: string;
}

export interface TrialBalanceRow {
  readonly currency: string;
  readonly total_debits: string;
  readonly total_credits: string;
}

export interface WalletBalance {
  readonly accountId: string;
  readonly currency: string;
  /** Credits minus debits: what the customer owns, per the ledger. */
  readonly ledgerBalance: string;
  /** Money reserved by active holds. */
  readonly heldAmount: string;
  /** ledgerBalance minus heldAmount: what the customer can spend right now. */
  readonly availableBalance: string;
}
