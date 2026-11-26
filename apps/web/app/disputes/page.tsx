'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { useAuth } from '../../components/AuthProvider';
import { DisputeForm } from '../../components/DisputeForm';
import { ErrorSummary } from '../../components/ErrorSummary';
import { LoadingState } from '../../components/LoadingState';
import { StatusBadge } from '../../components/StatusBadge';
import { demoDisputeReasons } from '../../data/demo';
import { createDispute, describeApiError, listTransactions } from '../../lib/api-client';
import type { TransactionView } from '../../lib/api-client';

export default function DisputesPage(): ReactElement {
  const { session, ready } = useAuth();
  const [transactions, setTransactions] = useState<readonly TransactionView[]>([]);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<readonly string[]>([]);
  const userId = session?.user.id ?? null;
  const isCustomer = session?.user.role === 'customer';

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErrors([]);
    try {
      const response = await listTransactions();
      setTransactions(response.data);
    } catch (error: unknown) {
      setTransactions([]);
      setErrors([describeApiError(error, 'The transactions could not be loaded.')]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (userId === null || !isCustomer) {
      setTransactions([]);
      return;
    }
    void load();
  }, [ready, userId, isCustomer, load]);

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Disputes</h1>
          <p className="mt-1 text-sm text-slate-600">
            Raise a case against one of your own posted transactions.
          </p>
        </div>
        <StatusBadge tone="info">Customer only</StatusBadge>
      </header>

      {!ready ? <LoadingState label="Checking session…" /> : null}

      {ready && userId === null ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-6 text-sm text-slate-600">
          <p>Sign in as the customer demo user to open a dispute.</p>
          <Link
            href="/login"
            className="mt-3 inline-block rounded-lg bg-sky-700 px-4 py-2 font-semibold text-white hover:bg-sky-800"
          >
            Go to login
          </Link>
        </div>
      ) : null}

      {userId !== null && !isCustomer ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Only the customer who owns a transaction may open a dispute. Sign in as
          customer@fincore.test to try this screen.
        </p>
      ) : null}

      {userId !== null && isCustomer ? (
        <>
          <ErrorSummary errors={errors} title="Could not prepare the dispute form" />
          {loading ? <LoadingState label="Loading transactions…" /> : null}
          {!loading ? (
            <DisputeForm
              transactions={transactions}
              reasons={demoDisputeReasons}
              submitDispute={createDispute}
            />
          ) : null}
        </>
      ) : null}
    </section>
  );
}
