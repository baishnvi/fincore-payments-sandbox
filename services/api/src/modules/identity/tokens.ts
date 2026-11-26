import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { AppError } from '../../lib/errors.js';
import type { UserRole } from './identity.types.js';

/**
 * Token handling.
 *
 * Access tokens are short-lived JWTs signed with HS256. Refresh tokens are
 * opaque random strings: the client holds the token, the database holds only
 * its SHA-256 digest, so a database leak cannot be replayed.
 */

const ISSUER = 'fincore';
const AUDIENCE = 'fincore-api';
const REFRESH_TOKEN_BYTES = 32;
const MFA_CODE_DIGITS = 6;
const MFA_CODE_MAXIMUM = 10 ** MFA_CODE_DIGITS;

export interface AccessTokenClaims {
  readonly userId: string;
  readonly sessionId: string;
  readonly role: UserRole;
}

const ROLES: readonly UserRole[] = [
  'customer',
  'support_agent',
  'operations_analyst',
  'finance_admin',
  'platform_admin',
];

export async function signAccessToken(
  claims: AccessTokenClaims,
  secret: string,
  ttlSeconds: number,
): Promise<string> {
  return new SignJWT({ sid: claims.sessionId, role: claims.role })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(claims.userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${String(ttlSeconds)}s`)
    .sign(secretKey(secret));
}

export async function verifyAccessToken(token: string, secret: string): Promise<AccessTokenClaims> {
  try {
    const { payload } = await jwtVerify(token, secretKey(secret), {
      issuer: ISSUER,
      audience: AUDIENCE,
    });

    const userId = payload.sub;
    const sessionId = payload.sid;
    const role = payload.role;

    if (
      typeof userId !== 'string' ||
      typeof sessionId !== 'string' ||
      typeof role !== 'string' ||
      !ROLES.includes(role as UserRole)
    ) {
      throw new Error('Token payload is missing required claims');
    }

    return { userId, sessionId, role: role as UserRole };
  } catch {
    throw AppError.unauthorized('Access token is missing, invalid or expired');
  }
}

export function createRefreshToken(): { token: string; hash: string } {
  const token = randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
  return { token, hash: hashRefreshToken(token) };
}

export function hashRefreshToken(token: string): string {
  return `sha256:${createHash('sha256').update(token).digest('hex')}`;
}

/** Six digits, generated with the CSPRNG, zero-padded. */
export function generateMfaCode(): string {
  return String(randomInt(0, MFA_CODE_MAXIMUM)).padStart(MFA_CODE_DIGITS, '0');
}

/**
 * Keyed digest of a one-time code. The challenge id is part of the input, so a
 * code from one challenge can never validate another.
 */
export function hashMfaCode(code: string, challengeId: string, secret: string): string {
  return `sha256:${createHmac('sha256', secret).update(`${challengeId}:${code}`).digest('hex')}`;
}

export function mfaCodeMatches(
  code: string,
  challengeId: string,
  storedHash: string,
  secret: string,
): boolean {
  const candidate = Buffer.from(hashMfaCode(code, challengeId, secret), 'utf8');
  const expected = Buffer.from(storedHash, 'utf8');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

function secretKey(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}
