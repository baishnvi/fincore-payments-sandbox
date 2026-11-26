import { formatMoney } from '@fincore/shared';
import type { ReactElement } from 'react';
import type { TransactionView } from '../lib/api-contracts';
import { StatusBadge } from './StatusBadge';
import type { StatusTone } from './StatusBadge';

export interface TransactionListProps {
  readonly transactions: readonly TransactionView[];
}

export function TransactionList({ transactions }: TransactionListProps): ReactElement {
  if (transactions.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 p-6 text-sm text-slate-600">
        No transactions to display.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
      {transactions.map((transaction) => (
        <li key={transaction.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <p className="font-medium text-slate-900">{transaction.reference}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {transaction.counterparty ?? 'No counterparty supplied'} · {transaction.createdAt}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <p className="text-right text-sm font-semibold tabular-nums text-slate-900">
              {transaction.direction === 'credit' ? '+' : '−'}
              {transaction.amount.currency} {formatMoney(transaction.amount)}
            </p>
            <StatusBadge tone={toneFor(transaction.status)}>{transaction.status}</StatusBadge>
          </div>
        </li>
      ))}
    </ul>
  );
}

function toneFor(status: string): StatusTone {
  if (status === 'posted' || status === 'settled') return 'success';
  if (status === 'pending' || status === 'review') return 'warning';
  if (status === 'failed' || status === 'disputed') return 'danger';
  return 'neutral';
}
