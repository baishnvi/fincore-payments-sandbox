/**
 * One error type for the whole API.
 *
 * Every failure that a caller is allowed to see becomes an AppError with a
 * stable code and an HTTP status. Anything else is a bug and is logged, then
 * reported as a generic internal error: stack traces never leave the process.
 */

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INVALID_CREDENTIALS'
  | 'ACCOUNT_LOCKED'
  | 'INVALID_MFA_CODE'
  | 'SESSION_EXPIRED'
  | 'STEP_UP_REQUIRED'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly status: number;
  public readonly details?: unknown;

  public constructor(code: ErrorCode, message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
  }

  public static validation(message: string, details?: unknown): AppError {
    return new AppError('VALIDATION_ERROR', message, 400, details);
  }

  public static unauthorized(message = 'Authentication required'): AppError {
    return new AppError('UNAUTHORIZED', message, 401);
  }

  public static invalidCredentials(): AppError {
    // Deliberately identical for unknown email and wrong password: an attacker
    // must not be able to discover which accounts exist.
    return new AppError('INVALID_CREDENTIALS', 'Email or password is incorrect', 401);
  }

  public static forbidden(message = 'You do not have permission to do that'): AppError {
    return new AppError('FORBIDDEN', message, 403);
  }

  public static notFound(message = 'Resource not found'): AppError {
    return new AppError('NOT_FOUND', message, 404);
  }

  public static conflict(message: string): AppError {
    return new AppError('CONFLICT', message, 409);
  }
}
