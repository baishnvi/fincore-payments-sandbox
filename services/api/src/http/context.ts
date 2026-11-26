import type { Request } from 'express';
import { AppError } from '../lib/errors.js';
import type { AuthenticatedUser, SessionRecord } from '../modules/identity/identity.types.js';

export interface AuthContext {
  readonly user: AuthenticatedUser;
  readonly session: SessionRecord;
}

// Express's Request is augmented so the authenticated identity and the request
// id travel with the request through middleware and into route handlers.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- augmenting Express's Request type
  namespace Express {
    interface Request {
      requestId: string;
      auth?: AuthContext;
      /** Raw JSON body, kept only for webhook signature verification. */
      rawBody?: string;
    }
  }
}

export function getAuth(request: Request): AuthContext {
  if (request.auth === undefined) throw AppError.unauthorized();
  return request.auth;
}

export function requestMeta(request: Request): {
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string;
} {
  const ipAddress = request.ip ?? null;
  const userAgent = request.get('user-agent') ?? null;
  return {
    ipAddress: ipAddress === '' ? null : ipAddress,
    userAgent: userAgent === '' ? null : userAgent,
    requestId: request.requestId,
  };
}
