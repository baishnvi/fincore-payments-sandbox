'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactElement } from 'react';

const LINKS = [
  { href: '/', label: 'Overview' },
  { href: '/accounts', label: 'Accounts' },
  { href: '/transfers', label: 'Transfers' },
  { href: '/transactions', label: 'Transactions' },
  { href: '/disputes', label: 'Disputes' },
  { href: '/risk', label: 'Risk' },
  { href: '/login', label: 'Login' },
  { href: '/api-health', label: 'API health' },
] as const;

export function NavBar(): ReactElement {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary" className="flex flex-wrap gap-x-1 gap-y-2">
      {LINKS.map((link) => {
        const active =
          pathname === link.href || (link.href !== '/' && pathname.startsWith(link.href));
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? 'page' : undefined}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              active ? 'bg-sky-700 text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
