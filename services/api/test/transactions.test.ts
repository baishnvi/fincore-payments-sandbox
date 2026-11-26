import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createTransaction } from './factories.js';
import {
  app,
  auditRowsFor,
  bearer,
  createActor,
  createFundedWallet,
  createPostedTransaction,
  truncateAll,
} from './helpers.js';

beforeEach(truncateAll);

describe('transactions · list and detail', () => {
  it('shows a customer only their own transactions', async () => {
    const alice = await createActor('customer');
    const bob = await createActor('customer');
    const aliceWallet = await createFundedWallet({
      customerId: alice.customerId!,
      amount: '300.0000',
    });
    await createFundedWallet({ customerId: bob.customerId!, amount: '400.0000' });

    const own = await request(app)
      .get('/transactions')
      .set('authorization', bearer(alice.accessToken))
      .expect(200);
    expect(own.body.data).toHaveLength(1);
    expect(own.body.data[0]).toMatchObject({
      id: aliceWallet.transactionId,
      customerId: alice.customerId,
      status: 'posted',
      amount: '300.0000',
      kind: 'deposit',
    });

    const other = await request(app)
      .get('/transactions')
      .query({ customerId: bob.customerId })
      .set('authorization', bearer(alice.accessToken))
      .expect(404);
    expect(other.body.error.code).toBe('NOT_FOUND');
  });

  it('lets staff list all transactions and filter by customer', async () => {
    const alice = await createActor('customer');
    const bob = await createActor('customer');
    const analyst = await createActor('operations_analyst');
    await createFundedWallet({ customerId: alice.customerId!, amount: '100.0000' });
    await createFundedWallet({ customerId: bob.customerId!, amount: '200.0000' });

    const all = await request(app)
      .get('/v1/transactions')
      .set('authorization', bearer(analyst.accessToken))
      .expect(200);
    expect(all.body.data).toHaveLength(2);

    const filtered = await request(app)
      .get('/transactions')
      .query({ customerId: alice.customerId })
      .set('authorization', bearer(analyst.accessToken))
      .expect(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0].customerId).toBe(alice.customerId);
  });

  it('returns transaction detail and hides other customers’ transactions', async () => {
    const owner = await createActor('customer');
    const intruder = await createActor('customer');
    const wallet = await createFundedWallet({ customerId: owner.customerId!, amount: '150.0000' });

    const detail = await request(app)
      .get(`/transactions/${wallet.transactionId}`)
      .set('authorization', bearer(owner.accessToken))
      .expect(200);
    expect(detail.body.data).toMatchObject({
      id: wallet.transactionId,
      reference: expect.any(String),
      status: 'posted',
      confirmedAt: null,
      confirmedBy: null,
    });
    expect(detail.body.data.postedAt).toBeTruthy();

    const hidden = await request(app)
      .get(`/transactions/${wallet.transactionId}`)
      .set('authorization', bearer(intruder.accessToken))
      .expect(404);
    expect(hidden.body.error.code).toBe('NOT_FOUND');

    const unknown = await request(app)
      .get(`/transactions/${randomUUID()}`)
      .set('authorization', bearer(owner.accessToken))
      .expect(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');
  });
});

describe('transactions · account statement', () => {
  it('returns ledger lines with a running balance in posting order', async () => {
    const customer = await createActor('customer');
    const wallet = await createFundedWallet({
      customerId: customer.customerId!,
      amount: '250.0000',
    });
    await createPostedTransaction({
      customerId: customer.customerId!,
      amount: '100.0000',
      fromLedgerAccountId: wallet.walletLedgerAccountId,
      toLedgerAccountId: wallet.cashLedgerAccountId,
    });

    const response = await request(app)
      .get(`/transactions/accounts/${wallet.walletAccountId}/statement`)
      .set('authorization', bearer(customer.accessToken))
      .expect(200);

    expect(response.body.data).toHaveLength(2);
    expect(
      response.body.data.map((line: { direction: string; amount: string; balance: string }) => ({
        direction: line.direction,
        amount: line.amount,
        balance: line.balance,
      })),
    ).toEqual([
      { direction: 'credit', amount: '250.0000', balance: '250.0000' },
      { direction: 'debit', amount: '100.0000', balance: '150.0000' },
    ]);
    expect(response.body.data[0].reference).toBeTruthy();
  });

  it('refuses a statement for another customer’s wallet or an unknown wallet', async () => {
    const owner = await createActor('customer');
    const intruder = await createActor('customer');
    const wallet = await createFundedWallet({ customerId: owner.customerId! });

    const hidden = await request(app)
      .get(`/transactions/accounts/${wallet.walletAccountId}/statement`)
      .set('authorization', bearer(intruder.accessToken))
      .expect(404);
    expect(hidden.body.error.code).toBe('NOT_FOUND');

    const unknown = await request(app)
      .get(`/transactions/accounts/${randomUUID()}/statement`)
      .set('authorization', bearer(owner.accessToken))
      .expect(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');

    const malformed = await request(app)
      .get('/transactions/accounts/nope/statement')
      .set('authorization', bearer(owner.accessToken))
      .expect(400);
    expect(malformed.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('transactions · step-up confirmation', () => {
  async function pendingTransaction(): Promise<string> {
    const created = await createTransaction({ status: 'pending' });
    return created.id;
  }

  it('requires step-up before confirming and records who confirmed', async () => {
    const admin = await createActor('finance_admin');
    const pending = await pendingTransaction();

    const withoutStepUp = await request(app)
      .post(`/transactions/${pending}/confirm`)
      .set('authorization', bearer(admin.accessToken))
      .expect(403);
    expect(withoutStepUp.body.error.code).toBe('STEP_UP_REQUIRED');

    const started = await request(app)
      .post('/auth/step-up/start')
      .set('authorization', bearer(admin.accessToken))
      .send({ password: admin.password })
      .expect(200);
    await request(app)
      .post('/auth/step-up/verify')
      .set('authorization', bearer(admin.accessToken))
      .send({
        challengeId: started.body.data.challengeId,
        code: started.body.data.devCode,
      })
      .expect(200);

    const confirmed = await request(app)
      .post(`/transactions/${pending}/confirm`)
      .set('authorization', bearer(admin.accessToken))
      .expect(200);
    expect(confirmed.body.data.confirmedBy).toBe(admin.id);
    expect(confirmed.body.data.confirmedAt).toBeTruthy();

    const audit = await auditRowsFor('transactions.confirmed', pending);
    expect(audit).toHaveLength(1);
    expect(audit[0]?.after).toMatchObject({ confirmedBy: admin.id });

    const again = await request(app)
      .post(`/transactions/${pending}/confirm`)
      .set('authorization', bearer(admin.accessToken))
      .expect(409);
    expect(again.body.error.code).toBe('CONFLICT');
  });

  it('refuses confirmation from customers and confirmation of unknown transactions', async () => {
    const customer = await createActor('customer');
    const forCustomer = await request(app)
      .post(`/transactions/${randomUUID()}/confirm`)
      .set('authorization', bearer(customer.accessToken))
      .expect(403);
    expect(forCustomer.body.error.code).toBe('FORBIDDEN');

    const admin = await createActor('platform_admin');
    const started = await request(app)
      .post('/auth/step-up/start')
      .set('authorization', bearer(admin.accessToken))
      .send({ password: admin.password })
      .expect(200);
    await request(app)
      .post('/auth/step-up/verify')
      .set('authorization', bearer(admin.accessToken))
      .send({
        challengeId: started.body.data.challengeId,
        code: started.body.data.devCode,
      })
      .expect(200);

    const unknown = await request(app)
      .post(`/transactions/${randomUUID()}/confirm`)
      .set('authorization', bearer(admin.accessToken))
      .expect(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');
  });
});
