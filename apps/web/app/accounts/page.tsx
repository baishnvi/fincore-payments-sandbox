'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { AccountList } from '../../components/AccountList';
import { useAuth } from '../../components/AuthProvider';
import { ErrorSummary } from '../../components/ErrorSummary';
import { LoadingState } from '../../components/LoadingState';
import { StatusBadge } from '../../components/StatusBadge';
import { describeApiError, listAccounts } from '../../lib/api-client';
import type { AccountView } from '../../lib/api-client';

export default function AccountsPage(): ReactElement {
  const { session, ready } = useAuth();
  const [accounts, setAccounts] = useState<readonly AccountView[]>([]);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<readonly string[]>([]);
  const userId = session?.user.id ?? null;

  const refresh = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErrors([]);
    try {
      const response = await listAccounts();
      setAccounts(response.data);
    } catch (error: unknown) {
      setAccounts([]);
      setErrors([describeApiError(error, 'The accounts could not be loaded.')]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (userId === null) {
      setAccounts([]);
      return;
    }
    void refresh();
  }, [ready, userId, refresh]);

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Accounts</h1>
          <p className="mt-1 text-sm text-slate-600">
            Live wallets for the signed-in user, with balances formatted from exact units.
          </p>
        </div>
        <StatusBadge tone={accounts.length > 0 ? 'success' : 'neutral'}>
          {accounts.length > 0 ? 'Live API response' : 'No wallets loaded'}
        </StatusBadge>
      </header>

      {!ready ? <LoadingState label="Checking session…" /> : null}

      {ready && userId === null ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-6 text-sm text-slate-600">
          <p>Sign in to see your wallets.</p>
          <Link
            href="/login"
            className="mt-3 inline-block rounded-lg bg-sky-700 px-4 py-2 font-semibold text-white hover:bg-sky-800"
          >
            Go to login
          </Link>
        </div>
      ) : null}

      {userId === null ? null : (
        <>
          <ErrorSummary errors={errors} title="Could not load accounts" />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                void refresh();
              }}
              disabled={loading}
              className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
            >
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
          {loading ? <LoadingState label="Loading accounts…" /> : null}
          {!loading ? <AccountList accounts={accounts} /> : null}
        </>
      )}
    </section>
  );
}
