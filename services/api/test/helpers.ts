import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/http/app.js';
import { loadConfig } from '../src/config/env.js';
import { withTransaction } from '../src/lib/db.js';
import { createLogger } from '../src/lib/logger.js';
import { hashPassword } from '../src/modules/identity/password.js';
import type { UserRole } from '../src/modules/identity/identity.types.js';
import {
  createCustomer,
  createLedgerAccount,
  createTransaction,
  createWallet,
  insertEntries,
} from './factories.js';
import { pool, truncateAll } from './db.js';

/**
 * Integration-test fixture helpers. All suites share one application instance
 * and one real database pool; `truncateAll` runs before every test.
 * No compatibility shims are installed: the tests exercise the real source.
 */

export const config = loadConfig('test');
export const app = createApp({
  pool,
  config,
  logger: createLogger({ level: 'warn', service: 'test-integration' }),
});

export const PASSWORD = 'DemoPass!234';
export { pool, truncateAll };

export interface TestUser {
  readonly id: string;
  readonly email: string;
  readonly role: UserRole;
  readonly customerId: string | null;
  readonly password: string;
  readonly accessToken: string;
}

export interface CreatedUser {
  readonly id: string;
  readonly email: string;
  readonly role: UserRole;
  readonly customerId: string | null;
  readonly password: string;
}

export function bearer(token: string): string {
  return `Bearer ${token}`;
}

/** Narrows an untyped HTTP response field before it is used in a URL or query. */
export function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export type FundedWallet = Awaited<ReturnType<typeof createFundedWallet>>;
export type ActorWithWallet = TestUser & FundedWallet;

/** Creates a user row; customer roles get their own customer row as required by 0003. */
export async function createUser(role: UserRole): Promise<CreatedUser> {
  const email = `${role}-${randomUUID()}@test.local`;
  let customerId: string | null = null;

  if (role === 'customer') {
    customerId = (await createCustomer({ email, fullName: 'Integration Customer' })).id;
  }

  const result = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, role, customer_id)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [email, await hashPassword(PASSWORD), role, customerId],
  );
  const id = result.rows[0]?.id;
  if (id === undefined) throw new Error('Failed to create test user');

  return { id, email, role, customerId, password: PASSWORD };
}

/** Runs the real login + MFA flow and returns the access token. */
export async function loginAs(email: string, password = PASSWORD): Promise<string> {
  const challenge = await request(app).post('/auth/login').send({ email, password }).expect(200);

  const { challengeId, devCode } = challenge.body.data as {
    challengeId: string;
    devCode: string;
  };

  const verified = await request(app)
    .post('/auth/mfa/verify')
    .send({ challengeId, code: devCode })
    .expect(200);

  const token = verified.body.data.accessToken as string | undefined;
  if (token === undefined) throw new Error('MFA verification returned no access token');
  return token;
}

/** Creates a user and authenticates it in one call. */
export async function createActor(role: UserRole): Promise<TestUser> {
  const user = await createUser(role);
  return { ...user, accessToken: await loginAs(user.email, user.password) };
}

/** A real system cash ledger account, used to fund wallets and settle withdrawals. */
export async function createSystemCashAccount(
  currency = 'INR',
): Promise<{ id: string; code: string }> {
  const id = randomUUID();
  const code = 'CASH.SETTLEMENT';
  await pool.query(
    `INSERT INTO ledger_accounts (id, code, name, type, currency, is_system)
     VALUES ($1, $2, 'Platform cash at settlement bank', 'asset', $3, true)`,
    [id, code, currency],
  );
  return { id, code };
}

/** A wallet with a real, committed credit on its liability ledger account. */
export async function createFundedWallet(input: {
  customerId: string;
  amount?: string;
  currency?: string;
  cashLedgerAccountId?: string;
}): Promise<{
  walletAccountId: string;
  walletLedgerAccountId: string;
  cashLedgerAccountId: string;
  transactionId: string;
  reference: string;
  amount: string;
}> {
  const amount = input.amount ?? '1000.0000';
  const currency = input.currency ?? 'INR';
  let cashLedgerAccountId = input.cashLedgerAccountId;
  if (cashLedgerAccountId === undefined) {
    const existing = await pool.query<{ id: string }>(
      `SELECT id FROM ledger_accounts WHERE code = 'CASH.SETTLEMENT' AND currency = $1`,
      [currency],
    );
    cashLedgerAccountId = existing.rows[0]?.id ?? (await createSystemCashAccount(currency)).id;
  }
  const walletLedger = await createLedgerAccount({ type: 'liability', currency });
  const wallet = await createWallet({
    customerId: input.customerId,
    ledgerAccountId: walletLedger.id,
    currency,
  });
  const funding = await createTransaction({
    customerId: input.customerId,
    amount,
    currency,
    kind: 'deposit',
  });

  await withTransaction(pool, async (client) => {
    await insertEntries(client, funding.id, [
      { ledgerAccountId: cashLedgerAccountId, direction: 'debit', amount, currency },
      { ledgerAccountId: walletLedger.id, direction: 'credit', amount, currency },
    ]);
  });
  await pool.query(`UPDATE transactions SET status = 'posted', posted_at = now() WHERE id = $1`, [
    funding.id,
  ]);

  return {
    walletAccountId: wallet.id,
    walletLedgerAccountId: walletLedger.id,
    cashLedgerAccountId,
    transactionId: funding.id,
    reference: funding.reference,
    amount,
  };
}

/** A wallet with a fresh liability ledger account and no postings yet. */
export async function createEmptyWallet(
  customerId: string,
  currency = 'INR',
): Promise<{ walletAccountId: string; walletLedgerAccountId: string }> {
  const ledger = await createLedgerAccount({ type: 'liability', currency });
  const wallet = await createWallet({ customerId, ledgerAccountId: ledger.id, currency });
  return { walletAccountId: wallet.id, walletLedgerAccountId: ledger.id };
}

/** Creates a posted transaction with two balanced ledger lines for read-model tests. */
export async function createPostedTransaction(input: {
  customerId?: string;
  amount: string;
  currency?: string;
  fromLedgerAccountId: string;
  toLedgerAccountId: string;
  reference?: string;
}): Promise<{ id: string; reference: string }> {
  const currency = input.currency ?? 'INR';
  const reference =
    input.reference ?? `TX-${randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`;
  const created = await pool.query<{ id: string }>(
    `INSERT INTO transactions (reference, kind, status, amount, currency, customer_id, posted_at)
     VALUES ($1, 'transfer', 'posted', $2, $3, $4, now()) RETURNING id`,
    [reference, input.amount, currency, input.customerId ?? null],
  );
  const id = created.rows[0]?.id;
  if (id === undefined) throw new Error('Failed to create posted transaction');

  await withTransaction(pool, async (client) => {
    await insertEntries(client, id, [
      {
        ledgerAccountId: input.fromLedgerAccountId,
        direction: 'debit',
        amount: input.amount,
        currency,
      },
      {
        ledgerAccountId: input.toLedgerAccountId,
        direction: 'credit',
        amount: input.amount,
        currency,
      },
    ]);
  });

  return { id, reference };
}

export interface AuditRow {
  readonly actor_id: string | null;
  readonly actor_role: string | null;
  readonly action: string;
  readonly entity_type: string;
  readonly entity_id: string | null;
  readonly after: unknown;
  readonly request_id: string | null;
}

export async function auditRowsFor(action: string, entityId?: string): Promise<AuditRow[]> {
  const result = await pool.query<AuditRow>(
    `SELECT actor_id, actor_role, action, entity_type, entity_id, after, request_id
       FROM audit_log
      WHERE action = $1 AND ($2::text IS NULL OR entity_id = $2)
      ORDER BY id`,
    [action, entityId ?? null],
  );
  return result.rows;
}

/** Signed balance on a ledger account, read from the real database view. */
export async function ledgerBalance(ledgerAccountId: string): Promise<string> {
  const result = await pool.query<{ net_debit: string }>(
    'SELECT net_debit FROM account_balances WHERE ledger_account_id = $1',
    [ledgerAccountId],
  );
  return result.rows[0]?.net_debit ?? '0.0000';
}
