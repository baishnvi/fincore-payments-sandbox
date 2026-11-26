import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../http/app.js';
import { createLogger } from '../../lib/logger.js';
import { loadConfig } from '../../config/env.js';
import { hashPassword } from '../../modules/identity/password.js';
import { pool, truncateAll } from '../../../test/db.js';

const config = loadConfig('test');
const app = createApp({ pool, config, logger: createLogger({ level: 'warn', service: 'test' }) });

const BASE_PASSWORD = 'DemoPass!234';

async function createUser(
  role: string,
  password = BASE_PASSWORD,
): Promise<{ id: string; email: string; password: string }> {
  const email = `${role}-${Math.random().toString(36).slice(2, 8)}@test.local`;
  const hash = await hashPassword(password);

  let customerId: string | null = null;
  if (role === 'customer') {
    const customer = await pool.query<{ id: string }>(
      "INSERT INTO customers (full_name, email) VALUES ('Test Customer', $1) RETURNING id",
      [email],
    );
    customerId = customer.rows[0]?.id ?? null;
  }

  const result = await pool.query<{ id: string }>(
    'INSERT INTO users (email, password_hash, role, customer_id) VALUES ($1, $2, $3, $4) RETURNING id',
    [email, hash, role, customerId],
  );

  const id = result.rows[0]?.id;
  if (id === undefined) throw new Error('user insert failed');
  return { id, email, password };
}

function wrongCode(code: string): string {
  return code === '000000' ? '111111' : '000000';
}

async function setLock(userId: string, offsetMinutes: number): Promise<void> {
  await pool.query(
    `UPDATE users
        SET failed_login_attempts = 5,
            locked_until = now() + make_interval(mins => $2)
      WHERE id = $1`,
    [userId, offsetMinutes],
  );
}

async function login(
  email: string,
  password: string,
): Promise<{ accessToken: string; refreshToken: string; challengeId: string; code: string }> {
  const loginResponse = await request(app)
    .post('/auth/login')
    .send({ email, password })
    .expect(200);

  const { challengeId, devCode } = loginResponse.body.data;
  const verifyResponse = await request(app)
    .post('/auth/mfa/verify')
    .send({ challengeId, code: devCode })
    .expect(200);

  return {
    accessToken: verifyResponse.body.data.accessToken,
    refreshToken: verifyResponse.body.data.refreshToken,
    challengeId,
    code: devCode,
  };
}

beforeEach(truncateAll);

describe('identity · authentication', () => {
  it('rejects an unknown email with the same message as a wrong password', async () => {
    const user = await createUser('customer');

    const unknown = await request(app)
      .post('/auth/login')
      .send({ email: 'nobody@test.local', password: BASE_PASSWORD })
      .expect(401);

    const wrongReal = await request(app)
      .post('/auth/login')
      .send({ email: user.email, password: 'wrong-password' })
      .expect(401);

    expect(unknown.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrongReal.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('locks an account after five failed passwords', async () => {
    const user = await createUser('customer');

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app)
        .post('/auth/login')
        .send({ email: user.email, password: 'wrong' })
        .expect(401);
    }

    const locked = await request(app)
      .post('/auth/login')
      .send({ email: user.email, password: user.password })
      .expect(403);

    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('does not extend an active lock when more wrong passwords arrive', async () => {
    const user = await createUser('customer');
    await setLock(user.id, 15);

    const before = await pool.query<{ locked_until: Date; failed_login_attempts: number }>(
      'SELECT locked_until, failed_login_attempts FROM users WHERE id = $1',
      [user.id],
    );

    const rejected = await request(app)
      .post('/auth/login')
      .send({ email: user.email, password: 'wrong' })
      .expect(403);

    expect(rejected.body.error.code).toBe('ACCOUNT_LOCKED');

    const after = await pool.query<{ locked_until: Date; failed_login_attempts: number }>(
      'SELECT locked_until, failed_login_attempts FROM users WHERE id = $1',
      [user.id],
    );

    expect(after.rows[0]?.locked_until.toISOString()).toBe(
      before.rows[0]?.locked_until.toISOString(),
    );
    expect(after.rows[0]?.failed_login_attempts).toBe(5);
  });

  it('starts a fresh attempt window after a lock expires', async () => {
    const user = await createUser('customer');
    await setLock(user.id, -1);

    await request(app)
      .post('/auth/login')
      .send({ email: user.email, password: 'wrong' })
      .expect(401);

    const state = await pool.query<{ locked_until: Date | null; failed_login_attempts: number }>(
      'SELECT locked_until, failed_login_attempts FROM users WHERE id = $1',
      [user.id],
    );
    expect(state.rows[0]?.locked_until).toBeNull();
    expect(state.rows[0]?.failed_login_attempts).toBe(1);

    await request(app)
      .post('/auth/login')
      .send({ email: user.email, password: user.password })
      .expect(200);
  });

  it('blocks an existing session when the account is locked', async () => {
    const user = await createUser('customer');
    const tokens = await login(user.email, user.password);
    await setLock(user.id, 15);

    const response = await request(app)
      .get('/auth/me')
      .set('authorization', `Bearer ${tokens.accessToken}`)
      .expect(403);

    expect(response.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('returns a challenge and no tokens from /auth/login', async () => {
    const user = await createUser('customer');

    const response = await request(app)
      .post('/auth/login')
      .send({ email: user.email, password: user.password })
      .expect(200);

    expect(response.body.data.mfaRequired).toBe(true);
    expect(response.body.data.challengeId).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.body.data.devCode).toMatch(/^\d{6}$/);
    expect(response.body.data.accessToken).toBeUndefined();
  });

  it('verifies a valid MFA code and returns a working access token', async () => {
    const user = await createUser('customer');
    const tokens = await login(user.email, user.password);

    const me = await request(app)
      .get('/auth/me')
      .set('authorization', `Bearer ${tokens.accessToken}`)
      .expect(200);

    expect(me.body.data.user.role).toBe('customer');
    expect(me.body.data.permissions).toContain('transfers:create');
  });

  it('rejects a wrong MFA code and counts the attempt', async () => {
    const user = await createUser('customer');
    const loginResponse = await request(app)
      .post('/auth/login')
      .send({ email: user.email, password: user.password })
      .expect(200);

    const { challengeId, devCode } = loginResponse.body.data;

    const response = await request(app)
      .post('/auth/mfa/verify')
      .send({ challengeId, code: wrongCode(devCode) })
      .expect(401);

    expect(response.body.error.code).toBe('INVALID_MFA_CODE');
  });

  it('refuses to reuse a consumed challenge', async () => {
    const user = await createUser('customer');
    const tokens = await login(user.email, user.password);

    const second = await request(app)
      .post('/auth/mfa/verify')
      .send({ challengeId: tokens.challengeId, code: tokens.code })
      .expect(401);

    expect(second.body.error.code).toBe('INVALID_MFA_CODE');
  });

  it('allows only one of two concurrent verifications of the same challenge', async () => {
    const user = await createUser('customer');
    const loginResponse = await request(app)
      .post('/auth/login')
      .send({ email: user.email, password: user.password })
      .expect(200);
    const { challengeId, devCode } = loginResponse.body.data;

    const results = await Promise.all([
      request(app).post('/auth/mfa/verify').send({ challengeId, code: devCode }),
      request(app).post('/auth/mfa/verify').send({ challengeId, code: devCode }),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([200, 401]);
  });

  it('locks a challenge after five wrong codes', async () => {
    const user = await createUser('customer');
    const loginResponse = await request(app)
      .post('/auth/login')
      .send({ email: user.email, password: user.password })
      .expect(200);

    const { challengeId, devCode } = loginResponse.body.data;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app)
        .post('/auth/mfa/verify')
        .send({ challengeId, code: wrongCode(devCode) })
        .expect(401);
    }

    const sixth = await request(app)
      .post('/auth/mfa/verify')
      .send({ challengeId, code: loginResponse.body.data.devCode })
      .expect(401);

    expect(sixth.body.error.code).toBe('INVALID_MFA_CODE');
  });
});

describe('identity · sessions', () => {
  it('rotates the refresh token and invalidates the old one', async () => {
    const user = await createUser('customer');
    const tokens = await login(user.email, user.password);

    const refreshed = await request(app)
      .post('/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(200);

    expect(refreshed.body.data.accessToken).toBeTruthy();

    const reused = await request(app)
      .post('/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(401);

    expect(reused.body.error.code).toBe('SESSION_EXPIRED');
  });

  it('rotates a refresh token only once when two requests race', async () => {
    const user = await createUser('customer');
    const tokens = await login(user.email, user.password);

    const results = await Promise.all([
      request(app).post('/auth/refresh').send({ refreshToken: tokens.refreshToken }),
      request(app).post('/auth/refresh').send({ refreshToken: tokens.refreshToken }),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([200, 401]);
  });

  it('revokes the whole family when a rotated token is replayed', async () => {
    const user = await createUser('customer');
    const tokens = await login(user.email, user.password);

    const refreshed = await request(app)
      .post('/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(200);

    const newRefresh = refreshed.body.data.refreshToken;

    // Replay the already-rotated token.
    await request(app)
      .post('/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(401);

    // The legitimately issued replacement must also be dead.
    const followUp = await request(app)
      .post('/auth/refresh')
      .send({ refreshToken: newRefresh })
      .expect(401);

    expect(followUp.body.error.code).toBe('SESSION_EXPIRED');
  });

  it('revokes the session on logout', async () => {
    const user = await createUser('customer');
    const tokens = await login(user.email, user.password);

    await request(app)
      .post('/auth/logout')
      .set('authorization', `Bearer ${tokens.accessToken}`)
      .expect(204);

    const me = await request(app)
      .get('/auth/me')
      .set('authorization', `Bearer ${tokens.accessToken}`)
      .expect(401);

    expect(me.body.error.code).toBe('UNAUTHORIZED');
  });
});

describe('identity · authorization', () => {
  it('denies a customer access to an operations endpoint', async () => {
    const user = await createUser('customer');
    const tokens = await login(user.email, user.password);

    const response = await request(app)
      .get('/ops/ledger-summary')
      .set('authorization', `Bearer ${tokens.accessToken}`)
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('allows a finance administrator to read the ledger summary', async () => {
    const user = await createUser('finance_admin');
    const tokens = await login(user.email, user.password);

    const response = await request(app)
      .get('/ops/ledger-summary')
      .set('authorization', `Bearer ${tokens.accessToken}`)
      .expect(200);

    expect(response.body.data.trialBalance).toBeDefined();
    expect(response.body.data.invariantViolations).toBe(0);
  });

  it('requires step-up authentication before confirming a transaction', async () => {
    const admin = await createUser('finance_admin');
    const tokens = await login(admin.email, admin.password);

    const transaction = await pool.query<{ id: string }>(
      "INSERT INTO transactions (reference, kind, status, amount, currency) VALUES ('TX-STEP', 'transfer', 'pending', 50, 'INR') RETURNING id",
    );
    const transactionId = transaction.rows[0]?.id;
    if (transactionId === undefined) throw new Error('transaction insert failed');

    const withoutStepUp = await request(app)
      .post(`/transactions/${transactionId}/confirm`)
      .set('authorization', `Bearer ${tokens.accessToken}`)
      .expect(403);

    expect(withoutStepUp.body.error.code).toBe('STEP_UP_REQUIRED');

    const stepUp = await request(app)
      .post('/auth/step-up/start')
      .set('authorization', `Bearer ${tokens.accessToken}`)
      .send({ password: admin.password })
      .expect(200);

    await request(app)
      .post('/auth/step-up/verify')
      .set('authorization', `Bearer ${tokens.accessToken}`)
      .send({ challengeId: stepUp.body.data.challengeId, code: stepUp.body.data.devCode })
      .expect(200);

    const confirmed = await request(app)
      .post(`/transactions/${transactionId}/confirm`)
      .set('authorization', `Bearer ${tokens.accessToken}`)
      .expect(200);

    expect(confirmed.body.data.confirmedBy).toBe(admin.id);

    const audit = await pool.query<{ action: string }>(
      "SELECT action FROM audit_log WHERE entity_id = $1 AND action = 'transactions.confirmed'",
      [transactionId],
    );
    expect(audit.rowCount).toBe(1);

    const again = await request(app)
      .post(`/transactions/${transactionId}/confirm`)
      .set('authorization', `Bearer ${tokens.accessToken}`)
      .expect(409);

    expect(again.body.error.code).toBe('CONFLICT');
  });

  it('records security events in the audit trail', async () => {
    const admin = await createUser('finance_admin');
    await login(admin.email, admin.password);

    const rows = await pool.query<{ action: string }>(
      'SELECT action FROM audit_log WHERE actor_id = $1 ORDER BY id',
      [admin.id],
    );

    const actions = rows.rows.map((row) => row.action);
    expect(actions).toContain('auth.login.challenge_issued');
    expect(actions).toContain('auth.login.succeeded');
  });

  it('refuses to store a plaintext password', async () => {
    await expect(
      pool.query(
        "INSERT INTO users (email, password_hash, role) VALUES ('plain@test.local', 'not-a-hash', 'customer')",
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('echoes the request id in responses and headers', async () => {
    const response = await request(app)
      .get('/health')
      .set('x-request-id', 'test-request-12345678')
      .expect(200);

    expect(response.headers['x-request-id']).toBe('test-request-12345678');
  });

  it('rejects malformed JSON bodies', async () => {
    const response = await request(app)
      .post('/auth/login')
      .set('content-type', 'application/json')
      .send('{not json}')
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});
