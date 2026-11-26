import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../lib/errors.js';
import type { Logger } from '../../lib/logger.js';

export function notFound(request: Request, response: Response): void {
  response.status(404).json({
    error: { code: 'NOT_FOUND', message: 'No route matches this request' },
    requestId: request.requestId,
  });
}

export function errorHandler(logger: Logger) {
  return (error: unknown, request: Request, response: Response, _next: NextFunction): void => {
    if (error instanceof AppError) {
      response.status(error.status).json({
        error: { code: error.code, message: error.message, details: error.details },
        requestId: request.requestId,
      });
      return;
    }

    if (error instanceof SyntaxError && 'body' in error) {
      response.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Request body is not valid JSON' },
        requestId: request.requestId,
      });
      return;
    }

    logger.error('unhandled request error', {
      requestId: request.requestId,
      error: error instanceof Error ? error.message : String(error),
    });

    response.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
      requestId: request.requestId,
    });
  };
}
