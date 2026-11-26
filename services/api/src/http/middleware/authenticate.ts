import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../lib/errors.js';
import type { AppConfig } from '../../config/env.js';
import type { Pool } from 'pg';
import { getAuth } from '../../http/context.js';
import { can } from '../../modules/identity/rbac.js';
import type { Permission } from '../../modules/identity/rbac.js';
import { findSessionWithUser, touchSession } from '../../modules/identity/sessions.repo.js';
import type { SessionWithUser } from '../../modules/identity/sessions.repo.js';
import { toAuthenticatedUser } from '../../modules/identity/identity.types.js';
import { verifyAccessToken } from '../../modules/identity/tokens.js';

export type AuthDeps = { readonly pool: Pool; readonly config: AppConfig };

export function requireAuth(deps: AuthDeps) {
  return async (request: Request, _response: Response, next: NextFunction): Promise<void> => {
    try {
      const header = request.header('authorization') ?? '';
      const [scheme, token] = header.split(' ');
      if (scheme?.toLowerCase() !== 'bearer' || token === undefined) {
        throw AppError.unauthorized();
      }

      const claims = await verifyAccessToken(token, deps.config.jwtSecret);
      const found = await findSessionWithUser(deps.pool, claims.sessionId);
      assertUsableSession(found);

      request.auth = {
        user: toAuthenticatedUser(found.user),
        session: found.session,
      };
      await touchSession(deps.pool, found.session.id);
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requirePermission(permission: Permission) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    try {
      const { user } = getAuth(request);
      if (!can(user.role, permission)) throw AppError.forbidden();
      next();
    } catch (error) {
      next(error);
    }
  };
}

function assertUsableSession(found: SessionWithUser | null): asserts found is SessionWithUser {
  if (
    found === null ||
    found.session.revokedAt !== null ||
    found.session.expiresAt <= new Date() ||
    found.user.status !== 'active'
  ) {
    throw AppError.unauthorized('Session is no longer valid');
  }

  // Locking an account must also stop an attacker using a token they already
  // hold. A time-based lock still expires on its own.
  if (isLocked(found.user.lockedUntil)) {
    throw new AppError(
      'ACCOUNT_LOCKED',
      'Too many failed attempts. Try again in a few minutes.',
      403,
    );
  }
}

function isLocked(lockedUntil: Date | null): boolean {
  return lockedUntil !== null && lockedUntil > new Date();
}

export function requireStepUp(request: Request, _response: Response, next: NextFunction): void {
  try {
    const { session } = getAuth(request);
    if (session.stepUpExpiresAt === null || session.stepUpExpiresAt <= new Date()) {
      throw new AppError(
        'STEP_UP_REQUIRED',
        'Confirm your password and second factor to continue',
        403,
      );
    }
    next();
  } catch (error) {
    next(error);
  }
}
