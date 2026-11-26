'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import { useAuth } from './AuthProvider';

const ROLE_LABELS: Record<string, string> = {
  customer: 'Customer',
  support_agent: 'Support agent',
  operations_analyst: 'Operations analyst',
  finance_admin: 'Finance admin',
  platform_admin: 'Platform admin',
};

export function SessionBadge(): ReactElement {
  const { session, ready, signOut } = useAuth();
  const router = useRouter();

  if (!ready) {
    return <span className="text-xs text-slate-500">Checking session…</span>;
  }

  if (session === null) {
    return (
      <Link
        href="/login"
        className="rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-800"
      >
        Sign in
      </Link>
    );
  }

  const role = ROLE_LABELS[session.user.role] ?? session.user.role;

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="rounded-full bg-emerald-50 px-3 py-1 font-medium text-emerald-800">
        {session.user.email}
      </span>
      <span className="text-xs text-slate-500">{role}</span>
      <button
        type="button"
        onClick={() => {
          void signOut().then(() => {
            router.push('/login');
          });
        }}
        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
      >
        Sign out
      </button>
    </div>
  );
}
