import type { Request, Response } from 'express';
import { Router } from 'express';
import { getAuth } from '../../http/context.js';
import {
  requireAuth,
  requirePermission,
  requireStepUp,
} from '../../http/middleware/authenticate.js';
import { validateParams, validateQuery } from '../../http/middleware/validate.js';
import type { TransactionsDeps } from './transactions.service.js';
import {
  confirmTransaction,
  getStatement,
  getUserTransaction,
  listUserTransactions,
} from './transactions.service.js';
import {
  confirmTransactionParamsSchema,
  statementParamsSchema,
  transactionQuerySchema,
} from './transactions.schema.js';

export function createTransactionsRouter(deps: TransactionsDeps): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth(deps),
    requirePermission('transactions:read'),
    validateQuery(transactionQuerySchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const { customerId = null } = request.query as { customerId?: string };
      response.status(200).json({
        data: await listUserTransactions(deps, user, customerId),
        requestId: request.requestId,
      });
    },
  );

  router.get(
    '/accounts/:accountId/statement',
    requireAuth(deps),
    requirePermission('accounts:read'),
    validateParams(statementParamsSchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const { accountId } = request.params as { accountId: string };
      response
        .status(200)
        .json({ data: await getStatement(deps, user, accountId), requestId: request.requestId });
    },
  );

  router.get(
    '/:transactionId',
    requireAuth(deps),
    requirePermission('transactions:read'),
    validateParams(confirmTransactionParamsSchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const { transactionId } = request.params as { transactionId: string };
      response.status(200).json({
        data: await getUserTransaction(deps, user, transactionId),
        requestId: request.requestId,
      });
    },
  );

  router.post(
    '/:transactionId/confirm',
    requireAuth(deps),
    requirePermission('transactions:confirm'),
    requireStepUp,
    validateParams(confirmTransactionParamsSchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const { transactionId } = request.params as { transactionId: string };
      const result = await confirmTransaction(deps, {
        transactionId,
        user,
        requestId: request.requestId,
      });
      response.status(200).json({ data: result, requestId: request.requestId });
    },
  );

  return router;
}
