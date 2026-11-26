import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  app,
  auditRowsFor,
  bearer,
  createActor,
  createEmptyWallet,
  createFundedWallet,
  pool,
  truncateAll,
} from './helpers.js';
import type { ActorWithWallet } from './helpers.js';

interface LedgerEntryRow {
  readonly ledger_account_id: string;
  readonly direction: string;
  readonly amount: string;
  readonly currency: string;
}

async function entriesFor(transactionId: string): Promise<LedgerEntryRow[]> {
  const result = await pool.query<LedgerEntryRow>(
    `SELECT ledger_account_id, direction, amount, currency
       FROM ledger_entries WHERE transaction_id = $1 ORDER BY id`,
    [transactionId],
  );
  return result.rows;
}

async function countRows(table: string, where = '', params: unknown[] = []): Promise<number> {
  const result = await pool.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM ${table} ${where}`,
    params,
  );
  return Number(result.rows[0]?.count ?? '0');
}

async function fundedCustomer(amount = '1000.0000'): Promise<ActorWithWallet> {
  const customer = await createActor('customer');
  const wallet = await createFundedWallet({ customerId: customer.customerId!, amount });
  return { ...customer, ...wallet };
}

interface TransferBody {
  readonly fromAccountId: string;
  readonly amount: string;
  readonly currency: string;
  readonly idempotencyKey: string;
  readonly toAccountId?: string;
  readonly beneficiaryId?: string;
  readonly description?: string;
}

function body(input: {
  fromAccountId: string;
  amount?: string;
  toAccountId?: string;
  beneficiaryId?: string;
  currency?: string;
  idempotencyKey?: string;
  description?: string;
}): TransferBody {
  return {
    fromAccountId: input.fromAccountId,
    ...(input.toAccountId !== undefined ? { toAccountId: input.toAccountId } : {}),
    ...(input.beneficiaryId !== undefined ? { beneficiaryId: input.beneficiaryId } : {}),
    amount: input.amount ?? '125.5000',
    currency: input.currency ?? 'INR',
    idempotencyKey: input.idempotencyKey ?? randomUUID(),
    ...(input.description !== undefined ? { description: input.description } : {}),
  };
}

beforeEach(truncateAll);

describe('transfers · internal posting', () => {
  it('posts exactly two balanced entries, updates balances and versions, and writes the outbox', async () => {
    const sender = await fundedCustomer('1000.0000');
    const destination = await createEmptyWallet(sender.customerId!);

    const response = await request(app)
      .post('/transfers')
      .set('authorization', bearer(sender.accessToken))
      .send(
        body({
          fromAccountId: sender.walletAccountId,
          toAccountId: destination.walletAccountId,
          description: 'rent share',
        }),
      )
      .expect(201);

    expect(response.body.data).toMatchObject({
      status: 'posted',
      kind: 'transfer',
      amount: '125.5000',
      currency: 'INR',
      fromAccountId: sender.walletAccountId,
      toAccountId: destination.walletAccountId,
      beneficiaryId: null,
      version: 1,
    });
    expect(response.body.data.transactionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.body.data.reference).toMatch(/^TR-[A-Z0-9]+$/);

    const entries = await entriesFor(response.body.data.transactionId);
    expect(entries).toHaveLength(2);
    expect(entries).toEqual([
      {
        ledger_account_id: sender.walletLedgerAccountId,
        direction: 'debit',
        amount: '125.5000',
        currency: 'INR',
      },
      {
        ledger_account_id: destination.walletLedgerAccountId,
        direction: 'credit',
        amount: '125.5000',
        currency: 'INR',
      },
    ]);

    const balances = await pool.query<{ id: string; ledger_balance: string; version: number }>(
      `SELECT a.id, b.ledger_balance, a.version
         FROM accounts a JOIN account_available_balances b ON b.account_id = a.id
        WHERE a.id = ANY($1::uuid[]) ORDER BY a.id`,
      [[sender.walletAccountId, destination.walletAccountId]],
    );
    expect(balances.rows).toHaveLength(2);
    expect(balances.rows.find((row) => row.id === sender.walletAccountId)).toMatchObject({
      ledger_balance: '874.5000',
      version: 1,
    });
    expect(balances.rows.find((row) => row.id === destination.walletAccountId)).toMatchObject({
      ledger_balance: '125.5000',
      version: 1,
    });

    const outbox = await pool.query<{ event_type: string; payload: Record<string, unknown> }>(
      `SELECT event_type, payload FROM outbox_events
        WHERE aggregate_type = 'transaction' AND aggregate_id = $1`,
      [response.body.data.transactionId],
    );
    expect(outbox.rows).toHaveLength(1);
    expect(outbox.rows[0]?.event_type).toBe('transfer.posted');
    expect(outbox.rows[0]?.payload).toMatchObject({
      transactionId: response.body.data.transactionId,
      reference: response.body.data.reference,
      amount: '125.5000',
      currency: 'INR',
      customerId: sender.customerId,
      actorUserId: sender.id,
      toAccountId: destination.walletAccountId,
      beneficiaryId: null,
    });

    const audit = await auditRowsFor('transfers.created', response.body.data.transactionId);
    expect(audit).toHaveLength(1);
    expect(audit[0]?.actor_id).toBe(sender.id);

    const transaction = await pool.query<{ status: string; posted_at: Date; description: string }>(
      'SELECT status, posted_at, description FROM transactions WHERE id = $1',
      [response.body.data.transactionId],
    );
    expect(transaction.rows[0]?.status).toBe('posted');
    expect(transaction.rows[0]?.posted_at).toBeTruthy();
    expect(transaction.rows[0]?.description).toBe('rent share');

    const violations = await pool.query('SELECT * FROM ledger_invariant_violations');
    expect(violations.rowCount).toBe(0);
  });

  it('credits the destination of another customer on an internal transfer', async () => {
    const sender = await fundedCustomer('500.0000');
    const recipient = await createActor('customer');
    const destination = await createFundedWallet({
      customerId: recipient.customerId!,
      amount: '10.0000',
    });

    await request(app)
      .post('/transfers')
      .set('authorization', bearer(sender.accessToken))
      .send(
        body({
          fromAccountId: sender.walletAccountId,
          toAccountId: destination.walletAccountId,
          amount: '25.0000',
        }),
      )
      .expect(201);

    const balance = await pool.query<{ ledger_balance: string }>(
      'SELECT ledger_balance FROM account_available_balances WHERE account_id = $1',
      [destination.walletAccountId],
    );
    expect(balance.rows[0]?.ledger_balance).toBe('35.0000');
  });
});

describe('transfers · external withdrawal', () => {
  it('posts a withdrawal to the system cash account via the caller’s beneficiary', async () => {
    const sender = await fundedCustomer('1000.0000');
    const beneficiary = await request(app)
      .post('/beneficiaries')
      .set('authorization', bearer(sender.accessToken))
      .send({
        label: 'External bank',
        accountNumberLast4: '9876',
        bankCode: 'HDFC0001',
        currency: 'INR',
      })
      .expect(201);

    const response = await request(app)
      .post('/transfers')
      .set('authorization', bearer(sender.accessToken))
      .send(
        body({
          fromAccountId: sender.walletAccountId,
          beneficiaryId: beneficiary.body.data.id,
          amount: '75.2500',
        }),
      )
      .expect(201);

    expect(response.body.data).toMatchObject({
      kind: 'withdrawal',
      toAccountId: null,
      beneficiaryId: beneficiary.body.data.id,
      amount: '75.2500',
      status: 'posted',
    });

    const entries = await entriesFor(response.body.data.transactionId);
    expect(entries).toHaveLength(2);
    expect(entries).toEqual([
      {
        ledger_account_id: sender.walletLedgerAccountId,
        direction: 'debit',
        amount: '75.2500',
        currency: 'INR',
      },
      {
        ledger_account_id: sender.cashLedgerAccountId,
        direction: 'credit',
        amount: '75.2500',
        currency: 'INR',
      },
    ]);

    const cash = await pool.query<{ net_debit: string }>(
      'SELECT net_debit FROM account_balances WHERE ledger_account_id = $1',
      [sender.cashLedgerAccountId],
    );
    expect(cash.rows[0]?.net_debit).toBe('924.7500');

    const outbox = await pool.query<{ payload: Record<string, unknown> }>(
      `SELECT payload FROM outbox_events WHERE aggregate_id = $1`,
      [response.body.data.transactionId],
    );
    expect(outbox.rows[0]?.payload.beneficiaryId).toBe(beneficiary.body.data.id);
  });

  it('rejects a beneficiary belonging to another customer', async () => {
    const sender = await fundedCustomer();
    const other = await createActor('customer');
    const beneficiary = await request(app)
      .post('/beneficiaries')
      .set('authorization', bearer(other.accessToken))
      .send({
        label: 'Other bank',
        accountNumberLast4: '1111',
        bankCode: 'HDFC0001',
        currency: 'INR',
      })
      .expect(201);

    const response = await request(app)
      .post('/transfers')
      .set('authorization', bearer(sender.accessToken))
      .send(
        body({
          fromAccountId: sender.walletAccountId,
          beneficiaryId: beneficiary.body.data.id,
        }),
      )
      .expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(await countRows('transactions', 'WHERE customer_id = $1', [sender.customerId])).toBe(1);
  });
});

describe('transfers · idempotency', () => {
  it('replays the original response without posting a second time', async () => {
    const sender = await fundedCustomer('1000.0000');
    const destination = await createEmptyWallet(sender.customerId!);
    const transfer = body({
      fromAccountId: sender.walletAccountId,
      toAccountId: destination.walletAccountId,
      idempotencyKey: 'idem-replay-0001',
      amount: '40.0000',
    });

    const first = await request(app)
      .post('/transfers')
      .set('authorization', bearer(sender.accessToken))
      .send(transfer)
      .expect(201);
    const second = await request(app)
      .post('/transfers')
      .set('authorization', bearer(sender.accessToken))
      .send({ ...transfer })
      .expect(201);

    expect(second.body.data).toEqual(first.body.data);
    expect(second.body.data.transactionId).toBe(first.body.data.transactionId);
    expect(await countRows('transactions', 'WHERE customer_id = $1', [sender.customerId])).toBe(2);
    expect((await entriesFor(first.body.data.transactionId)).length).toBe(2);
    expect(
      await countRows('outbox_events', 'WHERE aggregate_id = $1', [first.body.data.transactionId]),
    ).toBe(1);

    const accounts = await pool.query<{ version: number }>(
      'SELECT version FROM accounts WHERE id = ANY($1::uuid[])',
      [[sender.walletAccountId, destination.walletAccountId]],
    );
    expect(accounts.rows.map((row) => row.version)).toEqual([1, 1]);
  });

  it('returns 409 when an idempotency key is reused with a different body', async () => {
    const sender = await fundedCustomer();
    const destination = await createEmptyWallet(sender.customerId!);
    const key = 'idem-conflict-0001';

    await request(app)
      .post('/transfers')
      .set('authorization', bearer(sender.accessToken))
      .send(
        body({
          fromAccountId: sender.walletAccountId,
          toAccountId: destination.walletAccountId,
          amount: '10.0000',
          idempotencyKey: key,
        }),
      )
      .expect(201);

    const response = await request(app)
      .post('/transfers')
      .set('authorization', bearer(sender.accessToken))
      .send(
        body({
          fromAccountId: sender.walletAccountId,
          toAccountId: destination.walletAccountId,
          amount: '20.0000',
          idempotencyKey: key,
        }),
      )
      .expect(409);
    expect(response.body.error.code).toBe('CONFLICT');
    expect(await countRows('transactions', 'WHERE customer_id = $1', [sender.customerId])).toBe(2);
  });
});

describe('transfers · rejected requests', () => {
  it('rejects insufficient funds without posting anything', async () => {
    const sender = await fundedCustomer('100.0000');
    const destination = await createEmptyWallet(sender.customerId!);

    const response = await request(app)
      .post('/transfers')
      .set('authorization', bearer(sender.accessToken))
      .send(
        body({
          fromAccountId: sender.walletAccountId,
          toAccountId: destination.walletAccountId,
          amount: '100.0001',
        }),
      )
      .expect(409);
    expect(response.body.error.code).toBe('CONFLICT');

    expect(await countRows('transactions', 'WHERE customer_id = $1', [sender.customerId])).toBe(1);
    expect(
      await countRows('ledger_entries', 'WHERE ledger_account_id = $1', [
        sender.walletLedgerAccountId,
      ]),
    ).toBe(1);
    expect(await countRows('outbox_events')).toBe(0);
    expect(await countRows('idempotency_keys')).toBe(0);

    const wallet = await pool.query<{ version: number; ledger_balance: string }>(
      `SELECT a.version, b.ledger_balance FROM accounts a
         JOIN account_available_balances b ON b.account_id = a.id WHERE a.id = $1`,
      [sender.walletAccountId],
    );
    expect(wallet.rows[0]).toMatchObject({ version: 0, ledger_balance: '100.0000' });
  });

  it('does not let a customer debit another customer’s wallet', async () => {
    const owner = await fundedCustomer('1000.0000');
    const intruder = await createActor('customer');
    const destination = await createEmptyWallet(intruder.customerId!);

    const response = await request(app)
      .post('/transfers')
      .set('authorization', bearer(intruder.accessToken))
      .send(
        body({
          fromAccountId: owner.walletAccountId,
          toAccountId: destination.walletAccountId,
        }),
      )
      .expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(await countRows('transactions', 'WHERE customer_id = $1', [owner.customerId])).toBe(1);
    expect(await countRows('outbox_events')).toBe(0);
  });

  it('rejects both destination types, neither destination, and a self-transfer', async () => {
    const sender = await fundedCustomer();
    const destination = await createEmptyWallet(sender.customerId!);
    const beneficiary = await request(app)
      .post('/beneficiaries')
      .set('authorization', bearer(sender.accessToken))
      .send({
        label: 'Both destinations',
        accountNumberLast4: '5555',
        bankCode: 'HDFC0001',
        currency: 'INR',
      })
      .expect(201);

    const both = await request(app)
      .post('/transfers')
      .set('authorization', bearer(sender.accessToken))
      .send(
        body({
          fromAccountId: sender.walletAccountId,
          toAccountId: destination.walletAccountId,
          beneficiaryId: beneficiary.body.data.id,
        }),
      )
      .expect(400);
    expect(both.body.error.code).toBe('VALIDATION_ERROR');

    const neither = await request(app)
      .post('/transfers')
      .set('authorization', bearer(sender.accessToken))
      .send({ ...body({ fromAccountId: sender.walletAccountId }), toAccountId: undefined })
      .expect(400);
    expect(neither.body.error.code).toBe('VALIDATION_ERROR');

    const self = await request(app)
      .post('/transfers')
      .set('authorization', bearer(sender.accessToken))
      .send(
        body({
          fromAccountId: sender.walletAccountId,
          toAccountId: sender.walletAccountId,
        }),
      )
      .expect(400);
    expect(self.body.error.code).toBe('VALIDATION_ERROR');

    expect(await countRows('transactions', 'WHERE customer_id = $1', [sender.customerId])).toBe(1);
  });

  it('rejects over-precise amounts and 5-decimal money strings', async () => {
    const sender = await fundedCustomer();
    const destination = await createEmptyWallet(sender.customerId!);

    for (const amount of ['1.00001', '0', '-10.0000', 'abc']) {
      const response = await request(app)
        .post('/transfers')
        .set('authorization', bearer(sender.accessToken))
        .send(
          body({
            fromAccountId: sender.walletAccountId,
            toAccountId: destination.walletAccountId,
            amount,
          }),
        )
        .expect(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('returns 404 for an unknown destination wallet', async () => {
    const sender = await fundedCustomer();

    const response = await request(app)
      .post('/transfers')
      .set('authorization', bearer(sender.accessToken))
      .send(
        body({
          fromAccountId: sender.walletAccountId,
          toAccountId: randomUUID(),
        }),
      )
      .expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 409 when a locked or frozen source wallet is used', async () => {
    const sender = await fundedCustomer();
    const destination = await createEmptyWallet(sender.customerId!);
    await pool.query(`UPDATE accounts SET status = 'frozen' WHERE id = $1`, [
      sender.walletAccountId,
    ]);

    const response = await request(app)
      .post('/transfers')
      .set('authorization', bearer(sender.accessToken))
      .send(
        body({
          fromAccountId: sender.walletAccountId,
          toAccountId: destination.walletAccountId,
        }),
      )
      .expect(409);
    expect(response.body.error.code).toBe('CONFLICT');
  });
});
