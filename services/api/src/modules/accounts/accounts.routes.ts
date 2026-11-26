import type { Request, Response } from 'express';
import { Router } from 'express';
import { getAuth } from '../../http/context.js';
import { requireAuth, requirePermission } from '../../http/middleware/authenticate.js';
import { validateParams, validateQuery } from '../../http/middleware/validate.js';
import { getAccount, getAccounts } from './accounts.service.js';
import type { AccountsDeps } from './accounts.service.js';
import { accountIdSchema, accountQuerySchema } from './accounts.schema.js';

export function createAccountsRouter(deps: AccountsDeps): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth(deps),
    requirePermission('accounts:read'),
    validateQuery(accountQuerySchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const { customerId = null } = request.query as { customerId?: string };
      const accounts = await getAccounts(deps, user, customerId);
      response.status(200).json({ data: accounts, requestId: request.requestId });
    },
  );

  router.get(
    '/:accountId',
    requireAuth(deps),
    requirePermission('accounts:read'),
    validateParams(accountIdSchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const { accountId } = request.params as { accountId: string };
      const account = await getAccount(deps, user, accountId);
      response.status(200).json({ data: account, requestId: request.requestId });
    },
  );

  return router;
}
