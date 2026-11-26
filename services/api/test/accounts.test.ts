import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, bearer, createActor, createFundedWallet, truncateAll } from './helpers.js';

beforeEach(truncateAll);

describe('accounts · listing', () => {
  it('shows a customer only their own wallets, even when another customer is requested', async () => {
    const alice = await createActor('customer');
    const bob = await createActor('customer');
    const aliceWallet = await createFundedWallet({ customerId: alice.customerId! });
    await createFundedWallet({ customerId: bob.customerId! });

    const own = await request(app)
      .get('/accounts')
      .set('authorization', bearer(alice.accessToken))
      .expect(200);

    expect(own.body.data).toHaveLength(1);
    expect(own.body.data[0]).toMatchObject({
      id: aliceWallet.walletAccountId,
      customerId: alice.customerId,
      currency: 'INR',
      status: 'active',
      version: 0,
      ledgerBalance: '1000.0000',
      heldAmount: '0.0000',
      availableBalance: '1000.0000',
    });

    const explicitOwn = await request(app)
      .get('/accounts')
      .query({ customerId: alice.customerId })
      .set('authorization', bearer(alice.accessToken))
      .expect(200);
    expect(explicitOwn.body.data.map((row: { id: string }) => row.id)).toEqual([
      aliceWallet.walletAccountId,
    ]);

    const other = await request(app)
      .get('/accounts')
      .query({ customerId: bob.customerId })
      .set('authorization', bearer(alice.accessToken))
      .expect(404);
    expect(other.body.error.code).toBe('NOT_FOUND');
  });

  it('lets staff list all wallets and filter by customerId', async () => {
    const alice = await createActor('customer');
    const bob = await createActor('customer');
    const staff = await createActor('support_agent');
    const aliceWallet = await createFundedWallet({ customerId: alice.customerId! });
    const bobWallet = await createFundedWallet({ customerId: bob.customerId! });

    const all = await request(app)
      .get('/accounts')
      .set('authorization', bearer(staff.accessToken))
      .expect(200);
    expect(all.body.data.map((row: { id: string }) => row.id).sort()).toEqual(
      [aliceWallet.walletAccountId, bobWallet.walletAccountId].sort(),
    );

    const filtered = await request(app)
      .get('/accounts')
      .query({ customerId: bob.customerId })
      .set('authorization', bearer(staff.accessToken))
      .expect(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0].id).toBe(bobWallet.walletAccountId);
  });

  it('rejects anonymous calls and malformed filters', async () => {
    const anonymous = await request(app).get('/accounts').expect(401);
    expect(anonymous.body.error.code).toBe('UNAUTHORIZED');

    const staff = await createActor('finance_admin');
    const invalid = await request(app)
      .get('/accounts')
      .query({ customerId: 'not-a-uuid' })
      .set('authorization', bearer(staff.accessToken))
      .expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('accounts · detail', () => {
  it('returns one wallet with its balances', async () => {
    const customer = await createActor('customer');
    const wallet = await createFundedWallet({
      customerId: customer.customerId!,
      amount: '250.5000',
    });

    const response = await request(app)
      .get(`/accounts/${wallet.walletAccountId}`)
      .set('authorization', bearer(customer.accessToken))
      .expect(200);

    expect(response.body.data.id).toBe(wallet.walletAccountId);
    expect(response.body.data.ledgerAccountId).toBe(wallet.walletLedgerAccountId);
    expect(response.body.data.ledgerBalance).toBe('250.5000');
    expect(response.body.data.availableBalance).toBe('250.5000');
    expect(response.body.requestId).toBeTruthy();
  });

  it('hides another customer’s wallet behind a 404', async () => {
    const owner = await createActor('customer');
    const intruder = await createActor('customer');
    const wallet = await createFundedWallet({ customerId: owner.customerId! });

    const response = await request(app)
      .get(`/accounts/${wallet.walletAccountId}`)
      .set('authorization', bearer(intruder.accessToken))
      .expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 404 for an unknown wallet and 400 for a malformed id', async () => {
    const customer = await createActor('customer');

    const unknown = await request(app)
      .get(`/accounts/${randomUUID()}`)
      .set('authorization', bearer(customer.accessToken))
      .expect(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');

    const malformed = await request(app)
      .get('/accounts/not-a-uuid')
      .set('authorization', bearer(customer.accessToken))
      .expect(400);
    expect(malformed.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('lets an operations analyst read any wallet', async () => {
    const owner = await createActor('customer');
    const staff = await createActor('operations_analyst');
    const wallet = await createFundedWallet({ customerId: owner.customerId! });

    const response = await request(app)
      .get(`/v1/accounts/${wallet.walletAccountId}`)
      .set('authorization', bearer(staff.accessToken))
      .expect(200);
    expect(response.body.data.customerId).toBe(owner.customerId);
  });
});
