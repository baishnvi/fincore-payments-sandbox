'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { useAuth } from '../../components/AuthProvider';
import { ErrorSummary } from '../../components/ErrorSummary';
import { LoadingState } from '../../components/LoadingState';
import { StatusBadge } from '../../components/StatusBadge';
import { TransferForm } from '../../components/TransferForm';
import type { AccountOption } from '../../components/TransferForm';
import {
  createTransfer,
  describeApiError,
  listAccounts,
  listBeneficiaries,
} from '../../lib/api-client';

const TRANSFER_ROLES = new Set(['customer', 'finance_admin']);

export default function TransfersPage(): ReactElement {
  const { session, ready } = useAuth();
  const [accounts, setAccounts] = useState<readonly AccountOption[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<readonly AccountOption[]>([]);
  const [currency, setCurrency] = useState('INR');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<readonly string[]>([]);
  const userId = session?.user.id ?? null;
  const role = session?.user.role ?? null;

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErrors([]);
    try {
      const [accountResponse, beneficiaryResponse] = await Promise.all([
        listAccounts(),
        listBeneficiaries(),
      ]);
      setAccounts(
        accountResponse.data.map((account) => ({
          id: account.id,
          label: `${account.name} (${account.numberMasked})`,
        })),
      );
      setBeneficiaries(
        beneficiaryResponse.data.map((beneficiary) => ({
          id: beneficiary.id,
          label: `${beneficiary.label} · ••••${beneficiary.accountNumberLast4} (${beneficiary.bankCode})`,
        })),
      );
      const first = accountResponse.data[0];
      if (first !== undefined) setCurrency(first.balance.currency);
    } catch (error: unknown) {
      setAccounts([]);
      setBeneficiaries([]);
      setErrors([describeApiError(error, 'The transfer options could not be loaded.')]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (userId === null) {
      setAccounts([]);
      setBeneficiaries([]);
      return;
    }
    void load();
  }, [ready, userId, load]);

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Transfers</h1>
          <p className="mt-1 text-sm text-slate-600">
            Move money between wallets or to a saved beneficiary. Amounts stay exact decimal
            strings all the way to PostgreSQL.
          </p>
        </div>
        <StatusBadge tone="info">Live ledger</StatusBadge>
      </header>

      {!ready ? <LoadingState label="Checking session…" /> : null}

      {ready && userId === null ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-6 text-sm text-slate-600">
          <p>Sign in as a customer to submit a transfer.</p>
          <Link
            href="/login"
            className="mt-3 inline-block rounded-lg bg-sky-700 px-4 py-2 font-semibold text-white hover:bg-sky-800"
          >
            Go to login
          </Link>
        </div>
      ) : null}

      {userId !== null && role !== null && !TRANSFER_ROLES.has(role) ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          This role can read accounts but cannot create transfers. Sign in as the customer demo
          user to try a transfer.
        </p>
      ) : null}

      {userId !== null && role !== null && TRANSFER_ROLES.has(role) ? (
        <>
          <ErrorSummary errors={errors} title="Could not prepare the transfer form" />
          {loading ? <LoadingState label="Loading wallets and beneficiaries…" /> : null}
          {!loading ? (
            <TransferForm
              accounts={accounts}
              beneficiaries={beneficiaries}
              submitTransfer={createTransfer}
              currency={currency}
            />
          ) : null}
        </>
      ) : null}
    </section>
  );
}
