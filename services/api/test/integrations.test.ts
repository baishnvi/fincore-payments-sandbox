import { createHmac, randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createTransaction } from './factories.js';
import {
  asText,
  app,
  auditRowsFor,
  bearer,
  config,
  createActor,
  createFundedWallet,
  pool,
  truncateAll,
} from './helpers.js';
import type { ActorWithWallet } from './helpers.js';

function sign(rawBody: string): string {
  return `sha256=${createHmac('sha256', config.providerWebhookSecret).update(rawBody).digest('hex')}`;
}

async function postedTransaction(amount = '100.0000'): Promise<ActorWithWallet> {
  const customer = await createActor('customer');
  const wallet = await createFundedWallet({ customerId: customer.customerId!, amount });
  return { ...customer, ...wallet };
}

beforeEach(truncateAll);

describe('integrations · provider payments', () => {
  it('initiates a payment for a posted transaction and lists it', async () => {
    const finance = await createActor('finance_admin');
    const transaction = await postedTransaction('100.0000');
    const providerPaymentId = `pay_${randomUUID().slice(0, 8)}`;

    const created = await request(app)
      .post('/integrations/payments')
      .set('authorization', bearer(finance.accessToken))
      .send({
        transactionId: transaction.transactionId,
        provider: 'stripe',
        providerPaymentId,
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    expect(created.body.data).toMatchObject({
      transactionId: transaction.transactionId,
      provider: 'stripe',
      providerPaymentId,
      status: 'pending',
      amount: '100.0000',
      currency: 'INR',
    });

    const list = await request(app)
      .get('/integrations/payments')
      .query({ transactionId: transaction.transactionId })
      .set('authorization', bearer(finance.accessToken))
      .expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].id).toBe(created.body.data.id);

    const paymentRowId = asText(created.body.data.id);
    const detail = await request(app)
      .get(`/integrations/payments/${paymentRowId}`)
      .set('authorization', bearer(finance.accessToken))
      .expect(200);
    expect(detail.body.data.providerPaymentId).toBe(providerPaymentId);

    const audit = await auditRowsFor('payments.initiated', paymentRowId);
    expect(audit).toHaveLength(1);
    expect(audit[0]?.actor_role).toBe('finance_admin');

    const outbox = await pool.query<{ event_type: string }>(
      `SELECT event_type FROM outbox_events
        WHERE aggregate_type = 'provider_payment' AND aggregate_id = $1`,
      [created.body.data.id],
    );
    expect(outbox.rows).toEqual([{ event_type: 'payment.requested' }]);
  });

  it('rejects customers, unknown transactions and non-posted transactions', async () => {
    const customer = await createActor('customer');
    const finance = await createActor('finance_admin');
    const transaction = await postedTransaction();
    const payment = {
      transactionId: transaction.transactionId,
      provider: 'stripe',
      idempotencyKey: randomUUID(),
    };

    const forbidden = await request(app)
      .post('/integrations/payments')
      .set('authorization', bearer(customer.accessToken))
      .send(payment)
      .expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    const unknown = await request(app)
      .post('/integrations/payments')
      .set('authorization', bearer(finance.accessToken))
      .send({ ...payment, transactionId: randomUUID() })
      .expect(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');

    const pending = await createTransaction({ status: 'pending' });
    const conflict = await request(app)
      .post('/integrations/payments')
      .set('authorization', bearer(finance.accessToken))
      .send({ ...payment, transactionId: pending.id, idempotencyKey: randomUUID() })
      .expect(409);
    expect(conflict.body.error.code).toBe('CONFLICT');
  });
});

describe('integrations · signed webhooks', () => {
  async function paymentWithId(
    providerPaymentId: string,
  ): Promise<ActorWithWallet & { readonly providerPaymentId: string }> {
    const finance = await createActor('finance_admin');
    const transaction = await postedTransaction();
    await request(app)
      .post('/integrations/payments')
      .set('authorization', bearer(finance.accessToken))
      .send({
        transactionId: transaction.transactionId,
        provider: 'stripe',
        providerPaymentId,
        idempotencyKey: randomUUID(),
      })
      .expect(201);
    return { ...transaction, providerPaymentId };
  }

  it('accepts a correct HMAC over the exact raw body and updates the payment', async () => {
    const payment = await paymentWithId(`pay_hmac_${randomUUID().slice(0, 8)}`);
    const raw = JSON.stringify({
      provider: 'stripe',
      eventId: `evt_${randomUUID().slice(0, 8)}`,
      payload: { paymentId: payment.providerPaymentId, status: 'captured' },
    });

    const response = await request(app)
      .post('/integrations/webhooks')
      .set('content-type', 'application/json')
      .set('x-provider-signature', sign(raw))
      .send(raw)
      .expect(200);

    expect(response.body.data).toMatchObject({
      provider: 'stripe',
      signatureValid: true,
      duplicate: false,
    });

    const stored = await pool.query<{ signature_valid: boolean; event_id: string }>(
      'SELECT signature_valid, event_id FROM provider_webhook_events',
    );
    expect(stored.rows).toHaveLength(1);
    expect(stored.rows[0]?.signature_valid).toBe(true);

    const updated = await request(app)
      .get('/integrations/payments')
      .query({ transactionId: payment.transactionId })
      .set('authorization', bearer((await createActor('finance_admin')).accessToken))
      .expect(200);
    expect(updated.body.data[0].status).toBe('captured');
  });

  it('accepts a repeated event id without a second webhook row', async () => {
    const payment = await paymentWithId(`pay_dup_${randomUUID().slice(0, 8)}`);
    const raw = JSON.stringify({
      provider: 'stripe',
      eventId: 'evt_duplicate_0001',
      payload: { paymentId: payment.providerPaymentId, status: 'authorized' },
    });

    const first = await request(app)
      .post('/integrations/webhooks')
      .set('content-type', 'application/json')
      .set('x-provider-signature', sign(raw))
      .send(raw)
      .expect(200);
    const second = await request(app)
      .post('/integrations/webhooks')
      .set('content-type', 'application/json')
      .set('x-provider-signature', sign(raw))
      .send(raw)
      .expect(200);

    expect(first.body.data.duplicate).toBe(false);
    expect(second.status).toBe(200);
    expect(second.body.data.id).toBe(first.body.data.id);
    expect(second.body.data.duplicate).toBe(true);
    const count = await pool.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM provider_webhook_events',
    );
    expect(count.rows[0]?.count).toBe('1');
  });

  it('rejects missing, malformed and body-mismatched signatures with 401', async () => {
    const raw = JSON.stringify({
      provider: 'stripe',
      eventId: 'evt_bad_signature_0001',
      payload: { paymentId: 'pay_x', status: 'captured' },
    });

    const missing = await request(app)
      .post('/integrations/webhooks')
      .set('content-type', 'application/json')
      .send(raw)
      .expect(401);
    expect(missing.body.error.code).toBe('UNAUTHORIZED');

    const malformed = await request(app)
      .post('/integrations/webhooks')
      .set('content-type', 'application/json')
      .set('x-provider-signature', 'sha256=not-a-digest')
      .send(raw)
      .expect(401);
    expect(malformed.body.error.code).toBe('UNAUTHORIZED');

    const wrongBody = await request(app)
      .post('/integrations/webhooks')
      .set('content-type', 'application/json')
      .set('x-provider-signature', sign(raw))
      .send(
        JSON.stringify({
          provider: 'stripe',
          eventId: 'evt_bad_signature_0001',
          payload: { paymentId: 'pay_x', status: 'failed' },
        }),
      )
      .expect(401);
    expect(wrongBody.body.error.code).toBe('UNAUTHORIZED');

    const count = await pool.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM provider_webhook_events',
    );
    expect(count.rows[0]?.count).toBe('0');
  });

  it('ignores a valid webhook for an unknown payment', async () => {
    const raw = JSON.stringify({
      provider: 'stripe',
      eventId: 'evt_unknown_payment_0001',
      payload: { paymentId: 'pay_does_not_exist', status: 'captured' },
    });

    await request(app)
      .post('/integrations/webhooks')
      .set('content-type', 'application/json')
      .set('x-provider-signature', sign(raw))
      .send(raw)
      .expect(200);

    const count = await pool.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM provider_payments',
    );
    expect(count.rows[0]?.count).toBe('0');
  });
});

describe('integrations · notifications', () => {
  it('lists notifications and filters by user for staff roles', async () => {
    const user = await createActor('customer');
    const support = await createActor('support_agent');
    await pool.query(
      `INSERT INTO notifications (user_id, channel, recipient, subject, body)
       VALUES ($1, 'email', 'customer@example.test', 'Payment received', 'Your payment was received.')`,
      [user.id],
    );

    const all = await request(app)
      .get('/integrations/notifications')
      .set('authorization', bearer(support.accessToken))
      .expect(200);
    expect(all.body.data).toHaveLength(1);
    expect(all.body.data[0]).toMatchObject({
      userId: user.id,
      channel: 'email',
      status: 'queued',
      attempts: 0,
    });

    const filtered = await request(app)
      .get('/integrations/notifications')
      .query({ userId: user.id })
      .set('authorization', bearer(support.accessToken))
      .expect(200);
    expect(filtered.body.data).toHaveLength(1);

    const forbidden = await request(app)
      .get('/integrations/notifications')
      .set('authorization', bearer(user.accessToken))
      .expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
  });
});

describe('integrations · settlements and reconciliation', () => {
  const period = (): { periodStart: string; periodEnd: string } => ({
    periodStart: new Date(Date.now() - 3_600_000).toISOString(),
    periodEnd: new Date(Date.now() + 3_600_000).toISOString(),
  });

  it('records a settlement with an audit row and lists it by provider', async () => {
    const finance = await createActor('finance_admin');
    const settledAt = new Date().toISOString();

    const created = await request(app)
      .post('/integrations/settlements')
      .set('authorization', bearer(finance.accessToken))
      .send({
        provider: 'stripe',
        providerSettlementId: 'settlement_0001',
        amount: '100.0000',
        currency: 'INR',
        settledAt,
      })
      .expect(201);

    expect(created.body.data).toMatchObject({
      provider: 'stripe',
      providerSettlementId: 'settlement_0001',
      amount: '100.0000',
      currency: 'INR',
      status: 'pending',
    });

    const list = await request(app)
      .get('/integrations/settlements')
      .query({ provider: 'stripe' })
      .set('authorization', bearer(finance.accessToken))
      .expect(200);
    expect(list.body.data).toHaveLength(1);

    const audit = await auditRowsFor('settlements.recorded', created.body.data.id);
    expect(audit).toHaveLength(1);
    expect(audit[0]?.actor_role).toBe('integration');
  });

  it('matches a settlement against a seeded transaction reference', async () => {
    const finance = await createActor('finance_admin');
    const transaction = await postedTransaction('250.0000');
    await pool.query(
      `INSERT INTO settlements (provider, provider_settlement_id, amount, currency, settled_at)
       VALUES ('stripe', $1, '250.0000', 'INR', now())`,
      [transaction.reference],
    );

    const response = await request(app)
      .post('/integrations/reconciliation')
      .query({ provider: 'stripe', ...period() })
      .set('authorization', bearer(finance.accessToken))
      .expect(200);

    expect(response.body.data).toMatchObject({
      matched: [transaction.reference],
      mismatched: [],
      matchedCount: 1,
      mismatchedCount: 0,
    });

    const runs = await pool.query<{ matched_count: number; provider: string }>(
      'SELECT matched_count, provider FROM reconciliation_runs',
    );
    expect(runs.rows).toEqual([{ matched_count: 1, provider: 'stripe' }]);
  });

  it('reports unmatched settlements and validates the period', async () => {
    const finance = await createActor('finance_admin');
    await pool.query(
      `INSERT INTO settlements (provider, provider_settlement_id, amount, currency, settled_at)
       VALUES ('stripe', 'TX-NO-MATCH-0001', '25.0000', 'INR', now())`,
    );

    const response = await request(app)
      .post('/integrations/reconciliation')
      .query({ provider: 'stripe', ...period() })
      .set('authorization', bearer(finance.accessToken))
      .expect(200);
    expect(response.body.data).toMatchObject({
      matched: [],
      mismatched: ['TX-NO-MATCH-0001'],
      matchedCount: 0,
      mismatchedCount: 1,
    });

    const invalid = await request(app)
      .post('/integrations/reconciliation')
      .query({
        provider: 'stripe',
        periodStart: period().periodEnd,
        periodEnd: period().periodStart,
      })
      .set('authorization', bearer(finance.accessToken))
      .expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects malformed settlement amounts and dates', async () => {
    const finance = await createActor('finance_admin');
    const valid = {
      provider: 'stripe',
      providerSettlementId: 'settlement_bad',
      amount: '10.0000',
      currency: 'INR',
      settledAt: new Date().toISOString(),
    };

    for (const change of [
      { amount: '10.00001' },
      { currency: 'inr' },
      { settledAt: 'yesterday' },
    ]) {
      const response = await request(app)
        .post('/integrations/settlements')
        .set('authorization', bearer(finance.accessToken))
        .send({ ...valid, ...change })
        .expect(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
  });
});
