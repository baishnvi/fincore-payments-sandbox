'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { SyntheticEvent, ReactElement } from 'react';
import { useAuth } from '../../components/AuthProvider';
import { ErrorSummary } from '../../components/ErrorSummary';
import { LoadingState } from '../../components/LoadingState';
import { RiskPanel } from '../../components/RiskPanel';
import { StatusBadge } from '../../components/StatusBadge';
import { describeApiError, getRiskScore } from '../../lib/api-client';
import type { RiskScoreView } from '../../lib/api-client';

const DEMO_CUSTOMER_ID = '10000000-0000-4000-8000-000000000001';
const RISK_ROLES = new Set(['customer', 'operations_analyst', 'finance_admin', 'platform_admin']);

export default function RiskPage(): ReactElement {
  const { session, ready } = useAuth();
  const [customerId, setCustomerId] = useState('');
  const [score, setScore] = useState<RiskScoreView | null>(null);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<readonly string[]>([]);
  const role = session?.user.role ?? null;
  const ownCustomerId = session?.user.customerId ?? null;
  const signedIn = session !== null;

  const check = useCallback(async (id: string): Promise<void> => {
    if (id.trim() === '') {
      setErrors(['Enter a customer id to check.']);
      return;
    }
    setLoading(true);
    setErrors([]);
    try {
      const response = await getRiskScore(id.trim());
      setScore(response.data);
    } catch (error: unknown) {
      setScore(null);
      setErrors([describeApiError(error, 'The risk score could not be loaded.')]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!ready || !signedIn) return;

    if (role === 'customer') {
      if (ownCustomerId !== null) {
        setCustomerId(ownCustomerId);
        void check(ownCustomerId);
      }
      return;
    }

    setCustomerId((current) => (current === '' ? DEMO_CUSTOMER_ID : current));
  }, [ready, signedIn, role, ownCustomerId, check]);

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void check(customerId);
  };

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Risk</h1>
          <p className="mt-1 text-sm text-slate-600">
            A stored, explained score out of 100. This is a rating, not money.
          </p>
        </div>
        <StatusBadge tone={score === null ? 'neutral' : 'success'}>
          {score === null ? 'No score loaded' : 'Live API response'}
        </StatusBadge>
      </header>

      {!ready ? <LoadingState label="Checking session…" /> : null}

      {ready && session === null ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-6 text-sm text-slate-600">
          <p>Sign in to view a risk score.</p>
          <Link
            href="/login"
            className="mt-3 inline-block rounded-lg bg-sky-700 px-4 py-2 font-semibold text-white hover:bg-sky-800"
          >
            Go to login
          </Link>
        </div>
      ) : null}

      {session !== null && role !== null && !RISK_ROLES.has(role) ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          This role cannot read risk decisions. Sign in as operations, finance, admin or the
          customer demo user.
        </p>
      ) : null}

      {session !== null && role !== null && RISK_ROLES.has(role) ? (
        <>
          <form
            onSubmit={handleSubmit}
            noValidate
            className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="min-w-64 flex-1 space-y-1">
              <label htmlFor="riskCustomerId" className="block text-sm font-medium text-slate-800">
                Customer id
              </label>
              <input
                id="riskCustomerId"
                value={customerId}
                onChange={(event) => {
                  setCustomerId(event.target.value);
                }}
                disabled={loading || role === 'customer'}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loading || role === 'customer'}
              className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
            >
              {loading ? 'Checking…' : 'Check risk score'}
            </button>
          </form>
          <ErrorSummary errors={errors} title="Risk score unavailable" />
          {loading ? <LoadingState label="Loading risk score…" /> : null}
          {!loading && score !== null ? <RiskPanel score={score} /> : null}
          {!loading && score === null && errors.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 p-6 text-sm text-slate-600">
              No risk assessment is stored for this customer yet.
            </p>
          ) : null}
          <p className="text-xs text-slate-500">
            The pre-filled customer id belongs to the synthetic Aarav Sharma demo profile.
          </p>
        </>
      ) : null}
    </section>
  );
}
