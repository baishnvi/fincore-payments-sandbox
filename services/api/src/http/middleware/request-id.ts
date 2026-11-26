import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export const requestIdMiddleware: RequestHandler = (request, response, next) => {
  const inbound = request.header('x-request-id');
  request.requestId =
    inbound !== undefined && REQUEST_ID_PATTERN.test(inbound) ? inbound : randomUUID();
  response.setHeader('x-request-id', request.requestId);
  next();
};
