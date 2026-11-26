/**
 * Identity types shared by the modules and the HTTP layer.
 *
 * These mirror the database enums. The database remains the source of truth;
 * the TypeScript unions exist so that a missing case fails the type checker.
 */

export type UserRole =
  'customer' | 'support_agent' | 'operations_analyst' | 'finance_admin' | 'platform_admin';

export type UserStatus = 'active' | 'locked' | 'disabled';

export type MfaPurpose = 'login' | 'step_up';

export interface UserRecord {
  readonly id: string;
  readonly email: string;
  readonly passwordHash: string;
  readonly role: UserRole;
  readonly customerId: string | null;
  readonly status: UserStatus;
  readonly failedLoginAttempts: number;
  readonly lockedUntil: Date | null;
}

/** The part of a user that is safe to send to a client. */
export interface AuthenticatedUser {
  readonly id: string;
  readonly email: string;
  readonly role: UserRole;
  readonly customerId: string | null;
}

/** Request metadata recorded with sessions and audit rows. */
export interface RequestMeta {
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
  readonly requestId: string;
}

export interface SessionRecord {
  readonly id: string;
  readonly userId: string;
  readonly familyId: string;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  readonly stepUpExpiresAt: Date | null;
}

export interface TokenPair {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly accessTokenExpiresAt: Date;
  readonly refreshTokenExpiresAt: Date;
}

export function toAuthenticatedUser(user: UserRecord): AuthenticatedUser {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    customerId: user.customerId,
  };
}
