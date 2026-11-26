import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { AppConfig } from '../../config/env.js';
import { withTransaction } from '../../lib/db.js';
import { AppError } from '../../lib/errors.js';
import type { Logger } from '../../lib/logger.js';
import { recordAudit } from '../audit/audit.repo.js';
import {
  MAXIMUM_MFA_ATTEMPTS,
  consumeChallenge,
  createChallenge,
  findChallenge,
  registerWrongAttempt,
} from './mfa.repo.js';
import type { MfaChallengeRecord } from './mfa.repo.js';
import { DUMMY_PASSWORD_HASH, verifyPassword } from './password.js';
import { permissionsFor } from './rbac.js';
import type { Permission } from './rbac.js';
import {
  createSession,
  findSessionByRefreshHashForUpdate,
  revokeFamily,
  revokeSession,
  setStepUpExpiry,
} from './sessions.repo.js';
import type { SessionWithUser } from './sessions.repo.js';
import {
  createRefreshToken,
  generateMfaCode,
  hashMfaCode,
  hashRefreshToken,
  mfaCodeMatches,
  signAccessToken,
} from './tokens.js';
import { toAuthenticatedUser } from './identity.types.js';
import type {
  AuthenticatedUser,
  RequestMeta,
  SessionRecord,
  TokenPair,
  UserRecord,
} from './identity.types.js';
import {
  findUserByEmail,
  findUserById,
  registerFailedLogin,
  registerSuccessfulLogin,
} from './users.repo.js';

/**
 * Identity use cases.
 *
 * The flow is always the same: verify, then write, then audit. Nothing is
 * marked as successful until the database transaction that records it commits.
 */

export interface IdentityDeps {
  readonly pool: Pool;
  readonly config: AppConfig;
  readonly logger: Logger;
}

export interface LoginChallenge {
  readonly mfaRequired: true;
  readonly challengeId: string;
  readonly expiresAt: Date;
  /** Present only outside production. The code is otherwise delivered by the MFA channel. */
  readonly devCode?: string;
}

const MAXIMUM_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const MFA_TTL_SECONDS = 300;

export async function startLogin(
  deps: IdentityDeps,
  input: { email: string; password: string } & RequestMeta,
): Promise<LoginChallenge> {
  const user = await findUserByEmail(deps.pool, input.email);

  // Keep unknown accounts indistinguishable from wrong passwords, but never
  // let a locked account verify another guess (or extend its own lock).
  if (user === null) {
    await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
    throw AppError.invalidCredentials();
  }

  assertUserCanAuthenticate(user);

  const passwordMatches = await verifyPassword(input.password, user.passwordHash);
  if (!passwordMatches) {
    await rejectPassword(deps, user, input.requestId);
  }

  return issueChallenge(deps, user, 'login', input.requestId);
}

export async function completeLogin(
  deps: IdentityDeps,
  input: { challengeId: string; code: string } & RequestMeta,
): Promise<TokenPair & { user: AuthenticatedUser }> {
  const challenge = await requireChallenge(deps, input.challengeId, 'login');
  await verifyChallengeCode(deps, challenge, input.code, input.requestId);

  const user = await findUserById(deps.pool, challenge.userId);
  if (user === null) throw AppError.unauthorized('Account is no longer available');
  assertUserCanAuthenticate(user);

  const sessionId = randomUUID();
  const familyId = randomUUID();
  const refresh = createRefreshToken();
  const refreshExpiresAt = new Date(Date.now() + deps.config.refreshTokenTtlSeconds * 1_000);

  await withTransaction(deps.pool, async (client) => {
    if (!(await consumeChallenge(client, challenge.id))) throw invalidMfaCode();
    await registerSuccessfulLogin(client, user.id);
    await createSession(client, {
      id: sessionId,
      userId: user.id,
      familyId,
      refreshTokenHash: refresh.hash,
      expiresAt: refreshExpiresAt,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });
    await recordAudit(client, {
      actorId: user.id,
      actorRole: user.role,
      action: 'auth.login.succeeded',
      entityType: 'session',
      entityId: sessionId,
      requestId: input.requestId,
    });
  });

  const tokens = await issueTokens(deps, user, sessionId, refresh.token, refreshExpiresAt);
  return { ...tokens, user: toAuthenticatedUser(user) };
}

export async function refreshTokens(
  deps: IdentityDeps,
  input: { refreshToken: string } & RequestMeta,
): Promise<TokenPair> {
  // The row lock is held for the whole decision, so two concurrent refreshes
  // cannot both rotate the same active token. A reuse revocation is committed
  // before the error is returned to the caller.
  const result = await withTransaction(deps.pool, async (client) => {
    const existing = await findSessionByRefreshHashForUpdate(
      client,
      hashRefreshToken(input.refreshToken),
    );
    if (existing === null) throw sessionExpired();

    // A revoked token being presented again means it was stolen or replayed.
    // The safe response is to revoke every token in that family.
    if (existing.session.revokedAt !== null) {
      await revokeFamilyWithAudit(client, existing, input.requestId);
      return { reused: true as const };
    }

    if (existing.session.expiresAt <= new Date()) throw sessionExpired();
    assertUserCanAuthenticate(existing.user);

    const tokens = await rotateSession(deps, client, existing, input);
    return { reused: false as const, tokens };
  });

  if (result.reused) throw sessionExpired();
  return result.tokens;
}

async function revokeFamilyWithAudit(
  client: PoolClient,
  existing: SessionWithUser,
  requestId: string,
): Promise<void> {
  await revokeFamily(client, existing.session.familyId, 'reuse_detected');
  await recordAudit(client, {
    actorId: existing.user.id,
    actorRole: existing.user.role,
    action: 'auth.refresh.reuse_detected',
    entityType: 'session',
    entityId: existing.session.id,
    requestId,
  });
}

async function rotateSession(
  deps: IdentityDeps,
  client: PoolClient,
  existing: SessionWithUser,
  input: RequestMeta,
): Promise<TokenPair> {
  const sessionId = randomUUID();
  const refresh = createRefreshToken();
  const refreshExpiresAt = new Date(Date.now() + deps.config.refreshTokenTtlSeconds * 1_000);

  await revokeSession(client, existing.session.id, 'rotated');
  await createSession(client, {
    id: sessionId,
    userId: existing.user.id,
    familyId: existing.session.familyId,
    refreshTokenHash: refresh.hash,
    expiresAt: refreshExpiresAt,
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
    stepUpExpiresAt: activeStepUp(existing.session),
  });
  await recordAudit(client, {
    actorId: existing.user.id,
    actorRole: existing.user.role,
    action: 'auth.refresh.rotated',
    entityType: 'session',
    entityId: sessionId,
    requestId: input.requestId,
  });

  return issueTokens(deps, existing.user, sessionId, refresh.token, refreshExpiresAt);
}

export async function logout(
  deps: IdentityDeps,
  input: { sessionId: string; user: AuthenticatedUser; requestId: string },
): Promise<void> {
  await withTransaction(deps.pool, async (client) => {
    await revokeSession(client, input.sessionId, 'logout');
    await recordAudit(client, {
      actorId: input.user.id,
      actorRole: input.user.role,
      action: 'auth.logout',
      entityType: 'session',
      entityId: input.sessionId,
      requestId: input.requestId,
    });
  });
}

export async function startStepUp(
  deps: IdentityDeps,
  input: { user: AuthenticatedUser; password: string } & RequestMeta,
): Promise<LoginChallenge> {
  const user = await findUserById(deps.pool, input.user.id);
  if (user === null) throw AppError.unauthorized('Account is no longer available');
  assertUserCanAuthenticate(user);

  const passwordMatches = await verifyPassword(input.password, user.passwordHash);
  if (!passwordMatches) {
    await rejectPassword(deps, user, input.requestId);
  }

  return issueChallenge(deps, user, 'step_up', input.requestId);
}

export async function completeStepUp(
  deps: IdentityDeps,
  input: {
    user: AuthenticatedUser;
    sessionId: string;
    challengeId: string;
    code: string;
    requestId: string;
  },
): Promise<{ stepUpExpiresAt: Date }> {
  const challenge = await requireChallenge(deps, input.challengeId, 'step_up');

  if (challenge.userId !== input.user.id) {
    throw new AppError('INVALID_MFA_CODE', 'Code is invalid or has expired', 401);
  }

  await verifyChallengeCode(deps, challenge, input.code, input.requestId);

  const stepUpExpiresAt = new Date(Date.now() + deps.config.stepUpTtlSeconds * 1_000);

  await withTransaction(deps.pool, async (client) => {
    if (!(await consumeChallenge(client, challenge.id))) throw invalidMfaCode();
    await setStepUpExpiry(client, input.sessionId, stepUpExpiresAt);
    await recordAudit(client, {
      actorId: input.user.id,
      actorRole: input.user.role,
      action: 'auth.step_up.succeeded',
      entityType: 'session',
      entityId: input.sessionId,
      requestId: input.requestId,
    });
  });

  return { stepUpExpiresAt };
}

export async function getProfile(
  deps: IdentityDeps,
  userId: string,
): Promise<{ user: AuthenticatedUser; permissions: Permission[] }> {
  const user = await findUserById(deps.pool, userId);
  if (user === null) throw AppError.unauthorized('Account is no longer available');

  return { user: toAuthenticatedUser(user), permissions: permissionsFor(user.role) };
}

// ---------------------------------------------------------------------------
// Shared steps
// ---------------------------------------------------------------------------

async function rejectPassword(
  deps: IdentityDeps,
  user: UserRecord,
  requestId: string,
): Promise<never> {
  // The failed-attempt counter and its audit row must commit even though the
  // login itself fails, so the error is thrown only after the transaction ends.
  await withTransaction(deps.pool, async (client) => {
    const result = await registerFailedLogin(client, user.id, MAXIMUM_FAILED_LOGINS, LOCK_MINUTES);
    await recordAudit(client, {
      actorId: user.id,
      actorRole: user.role,
      action: 'auth.login.failed',
      entityType: 'user',
      entityId: user.id,
      after: { lockedUntil: result.lockedUntil },
      requestId,
    });
    return result;
  });

  throw AppError.invalidCredentials();
}

function assertUserCanAuthenticate(user: UserRecord | null): asserts user is UserRecord {
  if (user === null) throw AppError.invalidCredentials();

  if (user.status !== 'active') {
    throw new AppError('ACCOUNT_LOCKED', 'This account is not active', 403);
  }

  if (user.lockedUntil !== null && user.lockedUntil > new Date()) {
    throw new AppError(
      'ACCOUNT_LOCKED',
      'Too many failed attempts. Try again in a few minutes.',
      403,
    );
  }
}

async function issueChallenge(
  deps: IdentityDeps,
  user: UserRecord,
  purpose: 'login' | 'step_up',
  requestId: string,
): Promise<LoginChallenge> {
  const challengeId = randomUUID();
  const code = generateMfaCode();
  const expiresAt = new Date(Date.now() + MFA_TTL_SECONDS * 1_000);

  await withTransaction(deps.pool, async (client) => {
    await createChallenge(client, {
      id: challengeId,
      userId: user.id,
      purpose,
      codeHash: hashMfaCode(code, challengeId, deps.config.mfaSecret),
      expiresAt,
    });

    await recordAudit(client, {
      actorId: user.id,
      actorRole: user.role,
      action: `auth.${purpose}.challenge_issued`,
      entityType: 'user',
      entityId: user.id,
      requestId,
    });
  });

  const challenge: LoginChallenge = { mfaRequired: true, challengeId, expiresAt };
  return deps.config.env === 'production' ? challenge : { ...challenge, devCode: code };
}

async function requireChallenge(
  deps: IdentityDeps,
  challengeId: string,
  purpose: 'login' | 'step_up',
): Promise<MfaChallengeRecord> {
  const challenge = await findChallenge(deps.pool, challengeId);
  if (challenge === null) throw invalidMfaCode();

  const unusable =
    challenge.purpose !== purpose ||
    challenge.consumedAt !== null ||
    challenge.expiresAt <= new Date() ||
    challenge.attempts >= MAXIMUM_MFA_ATTEMPTS;

  if (unusable) throw invalidMfaCode();

  return challenge;
}

async function verifyChallengeCode(
  deps: IdentityDeps,
  challenge: { id: string; userId: string; codeHash: string },
  code: string,
  requestId: string,
): Promise<void> {
  if (mfaCodeMatches(code, challenge.id, challenge.codeHash, deps.config.mfaSecret)) return;

  await withTransaction(deps.pool, async (client) => {
    await registerWrongAttempt(client, challenge.id);
    await recordAudit(client, {
      actorId: challenge.userId,
      action: 'auth.mfa.failed',
      entityType: 'mfa_challenge',
      entityId: challenge.id,
      requestId,
    });
  });

  throw invalidMfaCode();
}

function invalidMfaCode(): AppError {
  return new AppError('INVALID_MFA_CODE', 'Code is invalid or has expired', 401);
}

async function issueTokens(
  deps: IdentityDeps,
  user: UserRecord,
  sessionId: string,
  refreshToken: string,
  refreshTokenExpiresAt: Date,
): Promise<TokenPair> {
  const accessToken = await signAccessToken(
    { userId: user.id, sessionId, role: user.role },
    deps.config.jwtSecret,
    deps.config.accessTokenTtlSeconds,
  );

  return {
    accessToken,
    refreshToken,
    accessTokenExpiresAt: new Date(Date.now() + deps.config.accessTokenTtlSeconds * 1_000),
    refreshTokenExpiresAt,
  };
}

function activeStepUp(session: SessionRecord): Date | null {
  return session.stepUpExpiresAt !== null && session.stepUpExpiresAt > new Date()
    ? session.stepUpExpiresAt
    : null;
}

function sessionExpired(): AppError {
  return new AppError('SESSION_EXPIRED', 'Session is no longer valid, please sign in again', 401);
}
