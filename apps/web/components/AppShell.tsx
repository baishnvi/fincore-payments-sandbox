import type { ReactElement, ReactNode } from 'react';
import { NavBar } from './NavBar';
import { SessionBadge } from './SessionBadge';
import { StatusBadge } from './StatusBadge';

export interface AppShellProps {
  readonly children: ReactNode;
  readonly title?: string;
  readonly subtitle?: string;
}

export function AppShell({
  children,
  title = 'Financial customer portal',
  subtitle = 'A demonstration interface for the FinCore simulated wallet',
}: AppShellProps): ReactElement {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto w-full max-w-6xl px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-lg font-bold tracking-tight text-slate-900">FinCore</p>
              <p className="text-sm text-slate-500">{title}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <StatusBadge tone="info">Fictional data only</StatusBadge>
              <SessionBadge />
            </div>
          </div>
          <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
          <div className="mt-4">
            <NavBar />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</main>
      <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
        No real money, credentials or customer records are used in this assessment.
      </footer>
    </div>
  );
}
