import type { Request, Response } from 'express';
import { Router } from 'express';
import { requireAuth, requirePermission } from '../../http/middleware/authenticate.js';
import type { IdentityDeps } from '../identity/identity.service.js';
import { findInvariantViolations, getTrialBalance } from '../ledger/ledger.repo.js';

export function createOpsRouter(deps: IdentityDeps): Router {
  const router = Router();

  router.get(
    '/ledger-summary',
    requireAuth(deps),
    requirePermission('ledger:read'),
    async (request: Request, response: Response) => {
      const trialBalance = await getTrialBalance(deps.pool);
      const violations = await findInvariantViolations(deps.pool);
      response.status(200).json({
        data: {
          trialBalance,
          invariantViolations: violations.length,
        },
        requestId: request.requestId,
      });
    },
  );

  return router;
}
