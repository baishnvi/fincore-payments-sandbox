'use client';

import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { ErrorSummary } from '../../components/ErrorSummary';
import { LoadingState } from '../../components/LoadingState';
import { StatusBadge } from '../../components/StatusBadge';
import type { StatusTone } from '../../components/StatusBadge';
import { describeApiError, getAnalyticsHealth, getApiHealth } from '../../lib/api-client';
import type { ServiceHealth } from '../../lib/api-client';

export default function ApiHealthPage(): ReactElement {
  const [services, setServices] = useState<readonly ServiceHealth[]>([]);
  const [errors, setErrors] = useState<readonly string[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = async (): Promise<void> => {
    setLoading(true);
    setErrors([]);
    const results = await Promise.allSettled([getApiHealth(), getAnalyticsHealth()]);
    const next: ServiceHealth[] = [];
    const nextErrors: string[] = [];
    results.forEach((result, index) => {
      const label = index === 0 ? 'API' : 'Analytics';
      if (result.status === 'fulfilled') next.push(result.value.data);
      else nextErrors.push(`${label}: ${describeApiError(result.reason, 'health check failed')}`);
    });
    setServices(next);
    setErrors(nextErrors);
    setLoading(false);
  };

  useEffect(() => {
    void refresh();
  }, []);

  return (
    <HealthView
      services={services}
      errors={errors}
      loading={loading}
      onRefresh={() => {
        void refresh();
      }}
    />
  );
}

interface HealthViewProps {
  readonly services: readonly ServiceHealth[];
  readonly errors: readonly string[];
  readonly loading: boolean;
  readonly onRefresh: () => void;
}

function HealthView({ services, errors, loading, onRefresh }: HealthViewProps): ReactElement {
  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">API and analytics health</h1>
          <p className="mt-1 text-sm text-slate-600">
            Base URLs come from NEXT_PUBLIC_API_BASE_URL and NEXT_PUBLIC_ANALYTICS_BASE_URL.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
        >
          {loading ? 'Checking…' : 'Check again'}
        </button>
      </header>
      <ErrorSummary errors={errors} title="Health checks failed" />
      {loading && services.length === 0 ? (
        <LoadingState label="Checking configured services…" />
      ) : null}
      {!loading && services.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 p-6 text-sm text-slate-600">
          No service reported a health response. Start the services or check the configured URLs.
        </p>
      ) : null}
      <ul className="grid gap-4 sm:grid-cols-2">
        {services.map((service) => (
          <li
            key={service.name}
            className="space-y-2 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold capitalize text-slate-900">{service.name}</h2>
              <StatusBadge tone={toneFor(service.status)}>{service.status}</StatusBadge>
            </div>
            <p className="break-all text-xs text-slate-500">{service.baseUrl}</p>
            {service.detail === undefined ? null : (
              <p className="text-sm text-slate-700">{service.detail}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function toneFor(status: string): StatusTone {
  if (status === 'ok' || status === 'ready') return 'success';
  if (status === 'degraded') return 'warning';
  return 'danger';
}
