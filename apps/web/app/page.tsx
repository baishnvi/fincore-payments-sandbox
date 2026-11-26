import { formatMoney, sumMoney } from '@fincore/shared';
import type { Money } from '@fincore/shared';
import Link from 'next/link';
import type { ReactElement } from 'react';
import { AccountList } from '../components/AccountList';
import { StatusBadge } from '../components/StatusBadge';
import { demoAccounts } from '../data/demo';

const FEATURES = [
  {
    href: '/accounts',
    title: 'Accounts',
    copy: 'Review fictional balances rendered from BigInt units.',
  },
  {
    href: '/transfers',
    title: 'Transfers',
    copy: 'Submit an exact decimal amount with an idempotency key.',
  },
  {
    href: '/transactions',
    title: 'Transactions',
    copy: 'Inspect credits and debits without float arithmetic.',
  },
  {
    href: '/disputes',
    title: 'Disputes',
    copy: 'Open a case against a sample transaction.',
  },
  { href: '/risk', title: 'Risk', copy: 'View a score from the typed risk endpoint.' },
  {
    href: '/api-health',
    title: 'API health',
    copy: 'Check both configured services with graceful failures.',
  },
] as const;

export default function OverviewPage(): ReactElement {
  const total = sumMoney(demoAccounts.map((account) => account.balance));
  return <OverviewView total={total} />;
}

interface OverviewViewProps {
  readonly total: Money;
}

function OverviewHero(): ReactElement {
  return (
    <section className="rounded-2xl bg-slate-900 p-8 text-white shadow-sm sm:p-12">
      <StatusBadge tone="info">Assessment 01 · demo interface</StatusBadge>
      <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
        Move money with exact amounts
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base">
        This portal is the presentation layer of FinCore. It never computes money with JavaScript
        numbers: balances come from BigInt units and amounts leave the browser as four-place decimal
        strings.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/transfers"
          className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-400"
        >
          Try a transfer
        </Link>
        <Link
          href="/api-health"
          className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Check service health
        </Link>
      </div>
    </section>
  );
}

function OverviewView({ total }: OverviewViewProps): ReactElement {
  return (
    <div className="space-y-10">
      <OverviewHero />
      <section aria-labelledby="features-heading">
        <h2 id="features-heading" className="text-xl font-semibold text-slate-900">
          What you can explore
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <Link
              key={feature.href}
              href={feature.href}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-sky-300 hover:shadow-md"
            >
              <h3 className="font-semibold text-slate-900">{feature.title}</h3>
              <p className="mt-2 text-sm text-slate-600">{feature.copy}</p>
            </Link>
          ))}
        </div>
      </section>
      <section aria-labelledby="demo-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="demo-heading" className="text-xl font-semibold text-slate-900">
              Fictional demo snapshot
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Combined sample balance: INR {formatMoney(total)}. These accounts do not exist.
            </p>
          </div>
          <StatusBadge tone="warning">Sample data</StatusBadge>
        </div>
        <AccountList accounts={demoAccounts} />
      </section>
    </div>
  );
}
