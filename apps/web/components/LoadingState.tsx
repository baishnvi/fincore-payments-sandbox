import type { ReactElement } from 'react';

export interface LoadingStateProps {
  readonly label?: string;
}

export function LoadingState({ label = 'Loading…' }: LoadingStateProps): ReactElement {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600"
    >
      <span className="size-3 animate-pulse rounded-full bg-sky-500" aria-hidden="true" />
      {label}
    </div>
  );
}
