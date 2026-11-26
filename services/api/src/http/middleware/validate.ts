import type { NextFunction, Request, Response } from 'express';
import type { z } from 'zod';
import { AppError } from '../../lib/errors.js';

export function validateBody(schema: z.ZodType) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const result = schema.safeParse(request.body);
    if (!result.success) {
      next(
        AppError.validation(
          'Request body is invalid',
          result.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        ),
      );
      return;
    }

    request.body = result.data;
    next();
  };
}

export function validateQuery(schema: z.ZodType) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const result = schema.safeParse(request.query);
    if (!result.success) {
      next(
        AppError.validation(
          'Query string is invalid',
          result.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        ),
      );
      return;
    }
    // Express 5 defines `query` as a getter. Redefine the own property with the
    // parsed value so downstream handlers see validated, coerced query data.
    Object.defineProperty(request, 'query', {
      value: result.data,
      writable: true,
      configurable: true,
      enumerable: true,
    });
    next();
  };
}

export function validateParams(schema: z.ZodType) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const result = schema.safeParse(request.params);
    if (!result.success) {
      next(
        AppError.validation(
          'Request path is invalid',
          result.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        ),
      );
      return;
    }

    request.params = result.data as Record<string, string>;
    next();
  };
}
