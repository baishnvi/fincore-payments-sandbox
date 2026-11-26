import { formatMoney } from '@fincore/shared';
import type { ReactElement } from 'react';
import type { AccountView } from '../lib/api-contracts';
import { StatusBadge } from './StatusBadge';
import type { StatusTone } from './StatusBadge';

export interface AccountListProps {
  readonly accounts: readonly AccountView[];
}

export function AccountList({ accounts }: AccountListProps): ReactElement {
  if (accounts.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 p-6 text-sm text-slate-600">
        No accounts to display.
      </p>
    );
  }

  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {accounts.map((account) => (
        <li key={account.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-slate-900">{account.name}</h3>
              <p className="mt-0.5 text-xs tracking-wide text-slate-500">{account.numberMasked}</p>
            </div>
            <StatusBadge tone={toneForStatus(account.status)}>
              {labelFor(account.status)}
            </StatusBadge>
          </div>
          <p className="mt-5 text-xs uppercase tracking-wide text-slate-500">Available balance</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            <span className="mr-1 text-sm font-normal text-slate-500">
              {account.balance.currency}
            </span>
            {formatMoney(account.balance)}
          </p>
        </li>
      ))}
    </ul>
  );
}

function toneForStatus(status: string): StatusTone {
  if (status === 'active') return 'success';
  if (status === 'frozen' || status === 'hold') return 'warning';
  if (status === 'closed') return 'danger';
  return 'neutral';
}

function labelFor(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}
