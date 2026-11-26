import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { AppConfig } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import { query } from '../../lib/db.js';
import { recordAudit } from '../audit/audit.repo.js';
import type { AuthenticatedUser } from '../identity/identity.types.js';

export interface RiskDeps {
  readonly pool: Pool;
  readonly config: AppConfig;
}

export interface RiskSignalsInput {
  readonly amount: string;
  readonly averageBalance: string;
  readonly velocityLastHour: number;
  readonly hour: number;
  readonly newDevice: boolean;
  readonly crossBorder: boolean;
  readonly priorDisputes: number;
}

export interface RiskScoreResponse {
  readonly scoreId: string;
  readonly score: number;
  readonly band: 'low' | 'medium' | 'high';
  readonly amountRatio: string;
  readonly reasons: unknown[];
  readonly rulesVersion: string;
}

/** View model consumed by the browser risk page. A score is a rating, not money. */
export interface RiskScoreView {
  readonly customerId: string;
  readonly score: number;
  readonly band: 'low' | 'medium' | 'high';
  readonly evaluatedAt: Date;
  readonly reasons: readonly string[];
}

export async function scoreRisk(
  deps: RiskDeps,
  user: AuthenticatedUser,
  input: RiskSignalsInput,
  requestId: string,
): Promise<RiskScoreResponse> {
  const analytics = await requestAnalyticsScore(deps.config.analyticsBaseUrl, input);
  await persist(deps, user, analytics, requestId);
  return analytics;
}

/**
 * Returns the most recent stored decision. Customers see only their own row;
 * staff may query any customer. Nothing is recalculated here, so the browser
 * always shows exactly what was persisted and audited at scoring time.
 */
export async function getLatestRiskScore(
  deps: RiskDeps,
  user: AuthenticatedUser,
  requestedCustomerId: string | null,
): Promise<RiskScoreView> {
  const customerId = user.role === 'customer' ? user.customerId : requestedCustomerId;
  if (customerId === null) throw AppError.notFound('Risk assessment not found');

  const rows = await query<{
    score: number;
    band: 'low' | 'medium' | 'high';
    reasons: readonly unknown[];
    created_at: Date;
  }>(
    deps.pool,
    `SELECT score, band, reasons, created_at
       FROM risk_assessments
      WHERE customer_id = $1
      ORDER BY created_at DESC, id DESC
      LIMIT 1`,
    [customerId],
  );
  const row = rows[0];
  if (row === undefined) throw AppError.notFound('Risk assessment not found');

  return {
    customerId,
    score: row.score,
    band: row.band,
    evaluatedAt: row.created_at,
    reasons: Array.isArray(row.reasons) ? row.reasons.map(formatReason) : [],
  };
}

function formatReason(entry: unknown): string {
  if (typeof entry === 'string') return entry;
  if (typeof entry === 'object' && entry !== null) {
    const candidate = entry as Record<string, unknown>;
    if (typeof candidate.detail === 'string') return candidate.detail;
    if (typeof candidate.code === 'string') return candidate.code;
  }
  return String(entry);
}

async function requestAnalyticsScore(
  baseUrl: string,
  input: RiskSignalsInput,
): Promise<RiskScoreResponse> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl.replace(/\/$/, '')}/risk/score`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        amount: input.amount,
        average_balance: input.averageBalance,
        velocity_last_hour: input.velocityLastHour,
        hour: input.hour,
        new_device: input.newDevice,
        cross_border: input.crossBorder,
        prior_disputes: input.priorDisputes,
      }),
    });
  } catch {
    throw AppError.conflict('Risk service is unavailable');
  }

  if (!response.ok) throw AppError.conflict('Risk service rejected the request');
  const body: unknown = await response.json();
  if (!isAnalyticsResponse(body)) {
    throw new AppError('INTERNAL_ERROR', 'Risk service returned an invalid response', 500);
  }
  return toResponse(body);
}

function isAnalyticsResponse(value: unknown): value is {
  score_id: string;
  score: number;
  band: string;
  amount_ratio: string;
  reasons: unknown[];
  rules_version: string;
} {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.score_id === 'string' &&
    typeof candidate.score === 'number' &&
    typeof candidate.band === 'string' &&
    typeof candidate.amount_ratio === 'string' &&
    Array.isArray(candidate.reasons) &&
    typeof candidate.rules_version === 'string'
  );
}

function toResponse(body: {
  score_id: string;
  score: number;
  band: string;
  amount_ratio: string;
  reasons: unknown[];
  rules_version: string;
}): RiskScoreResponse {
  const band = body.band;
  if (band !== 'low' && band !== 'medium' && band !== 'high') {
    throw new AppError('INTERNAL_ERROR', 'Risk service returned an unknown band', 500);
  }
  return {
    scoreId: body.score_id,
    score: body.score,
    band,
    amountRatio: body.amount_ratio,
    reasons: body.reasons,
    rulesVersion: body.rules_version,
  };
}

async function persist(
  deps: RiskDeps,
  user: AuthenticatedUser,
  result: RiskScoreResponse,
  requestId: string,
): Promise<void> {
  await query(
    deps.pool,
    `INSERT INTO risk_assessments (id, customer_id, actor_user_id, scope, score, band, reasons, source)
     VALUES ($1, $2, $3, 'api.risk.score', $4, $5, $6::jsonb, 'analytics')`,
    [
      randomUUID(),
      user.customerId,
      user.id,
      result.score,
      result.band,
      JSON.stringify(result.reasons),
    ],
  );
  await recordAudit(deps.pool, {
    actorId: user.id,
    actorRole: user.role,
    action: 'risk.scored',
    entityType: 'risk_assessment',
    entityId: result.scoreId,
    after: { score: result.score, band: result.band, rulesVersion: result.rulesVersion },
    requestId,
  });
}
