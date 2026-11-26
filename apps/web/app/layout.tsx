import type { Metadata } from 'next';
import type { ReactElement, ReactNode } from 'react';
import { AppShell } from '../components/AppShell';
import { AuthProvider } from '../components/AuthProvider';
import './globals.css';

export const metadata: Metadata = {
  title: 'FinCore · Customer portal',
  description: 'A fictional financial customer frontend built with Next.js and exact money.',
};

export default function RootLayout({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <AppShell>{children}</AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}
