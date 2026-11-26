import type { ReactElement } from 'react';
import type { RiskScoreView } from '../lib/api-contracts';
import { StatusBadge } from './StatusBadge';
import type { StatusTone } from './StatusBadge';

export interface RiskPanelProps {
  readonly score: RiskScoreView;
}

export function RiskPanel({ score }: RiskPanelProps): ReactElement {
  const percent = Math.min(100, Math.max(0, score.score));
  const tone = toneFor(score.score);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500">
            Customer {score.customerId}
          </p>
          <p className="mt-1 text-3xl font-semibold tabular-nums text-slate-900">
            {score.score}/100
          </p>
        </div>
        <StatusBadge tone={tone}>{score.band}</StatusBadge>
      </div>
      <div
        className="mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-100"
        role="meter"
        aria-label="Risk score out of 100"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div className="h-full rounded-full bg-sky-600" style={{ width: `${String(percent)}%` }} />
      </div>
      <p className="mt-3 text-xs text-slate-500">Evaluated {score.evaluatedAt}</p>
      <h3 className="mt-5 text-sm font-semibold text-slate-900">Contributing factors</h3>
      {score.reasons.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">No factors were supplied.</p>
      ) : (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
          {score.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

function toneFor(score: number): StatusTone {
  if (score >= 70) return 'danger';
  if (score >= 40) return 'warning';
  return 'success';
}
