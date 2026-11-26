import type { ReactElement } from 'react';

export interface ErrorSummaryProps {
  readonly errors: readonly string[];
  readonly title?: string;
}

/** `role="alert"` makes validation and API failures announce immediately. */
export function ErrorSummary({
  errors,
  title = 'Please review',
}: ErrorSummaryProps): ReactElement | null {
  if (errors.length === 0) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      aria-atomic="true"
      className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
    >
      <p className="font-semibold">{title}</p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {errors.map((error, index) => (
          <li key={`${String(index)}-${error}`}>{error}</li>
        ))}
      </ul>
    </div>
  );
}
