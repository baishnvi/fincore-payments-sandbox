import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app, auditRowsFor, bearer, config, createActor, pool, truncateAll } from './helpers.js';

const SIGNALS = {
  amount: '1250.5000',
  averageBalance: '900.0000',
  velocityLastHour: 4,
  hour: 13,
  newDevice: true,
  crossBorder: false,
  priorDisputes: 1,
};

const ANALYTICS = {
  score_id: 'score-0001',
  score: 42,
  band: 'medium',
  amount_ratio: '1.3894',
  reasons: ['high_velocity', 'new_device'],
  rules_version: 'rules-2026-01',
};

beforeEach(truncateAll);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('risk · analytics integration', () => {
  it('sends snake_case signals and persists the returned score with an audit row', async () => {
    const customer = await createActor('customer');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(ANALYTICS), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await request(app)
      .post('/risk/score')
      .set('authorization', bearer(customer.accessToken))
      .send(SIGNALS)
      .expect(200);

    expect(response.body.data).toEqual({
      scoreId: ANALYTICS.score_id,
      score: ANALYTICS.score,
      band: ANALYTICS.band,
      amountRatio: ANALYTICS.amount_ratio,
      reasons: ANALYTICS.reasons,
      rulesVersion: ANALYTICS.rules_version,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${config.analyticsBaseUrl.replace(/\/$/, '')}/risk/score`);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'content-type': 'application/json' });
    const sentBody = typeof init.body === 'string' ? init.body : '';
    expect(JSON.parse(sentBody)).toEqual({
      amount: '1250.5000',
      average_balance: '900.0000',
      velocity_last_hour: 4,
      hour: 13,
      new_device: true,
      cross_border: false,
      prior_disputes: 1,
    });

    const assessments = await pool.query<{
      score: number;
      band: string;
      reasons: unknown[];
      source: string;
      customer_id: string | null;
      actor_user_id: string;
      scope: string;
    }>('SELECT * FROM risk_assessments');
    expect(assessments.rows).toHaveLength(1);
    expect(assessments.rows[0]).toMatchObject({
      score: 42,
      band: 'medium',
      reasons: ['high_velocity', 'new_device'],
      source: 'analytics',
      customer_id: customer.customerId,
      actor_user_id: customer.id,
      scope: 'api.risk.score',
    });

    const audit = await auditRowsFor('risk.scored', ANALYTICS.score_id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actor_id: customer.id,
      actor_role: 'customer',
      entity_type: 'risk_assessment',
      request_id: response.body.requestId,
    });
    expect(audit[0]?.after).toMatchObject({
      score: 42,
      band: 'medium',
      rulesVersion: 'rules-2026-01',
    });
  });

  it('allows an operations analyst without a customer link', async () => {
    const analyst = await createActor('operations_analyst');
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ ...ANALYTICS, band: 'low', score: 5 }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);

    await request(app)
      .post('/risk/score')
      .set('authorization', bearer(analyst.accessToken))
      .send(SIGNALS)
      .expect(200);

    const stored = await pool.query<{ customer_id: string | null; band: string }>(
      'SELECT customer_id, band FROM risk_assessments',
    );
    expect(stored.rows).toEqual([{ customer_id: null, band: 'low' }]);
  });

  it('returns 409 and persists nothing when the analytics service is unreachable', async () => {
    const customer = await createActor('customer');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));

    const response = await request(app)
      .post('/risk/score')
      .set('authorization', bearer(customer.accessToken))
      .send(SIGNALS)
      .expect(409);
    expect(response.body.error.code).toBe('CONFLICT');
    expect(response.body.error.message).toBe('Risk service is unavailable');

    const count = await pool.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM risk_assessments',
    );
    expect(count.rows[0]?.count).toBe('0');
  });

  it('returns 409 when the analytics service rejects the request', async () => {
    const customer = await createActor('customer');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('unavailable', { status: 503 })));

    const response = await request(app)
      .post('/risk/score')
      .set('authorization', bearer(customer.accessToken))
      .send(SIGNALS)
      .expect(409);
    expect(response.body.error.code).toBe('CONFLICT');
  });

  it('validates signals before calling analytics and forbids support agents', async () => {
    const customer = await createActor('customer');
    const support = await createActor('support_agent');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const invalid = await request(app)
      .post('/risk/score')
      .set('authorization', bearer(customer.accessToken))
      .send({ ...SIGNALS, amount: '1.00001' })
      .expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

    const forbidden = await request(app)
      .post('/risk/score')
      .set('authorization', bearer(support.accessToken))
      .send(SIGNALS)
      .expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
