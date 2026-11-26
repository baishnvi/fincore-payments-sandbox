import type { Request, Response } from 'express';
import { Router } from 'express';
import { getAuth } from '../../http/context.js';
import { requireAuth, requirePermission } from '../../http/middleware/authenticate.js';
import { validateBody, validateQuery } from '../../http/middleware/validate.js';
import type { RiskDeps, RiskSignalsInput } from './risk.service.js';
import { getLatestRiskScore, scoreRisk } from './risk.service.js';
import { riskQuerySchema, riskScoreSchema } from './risk.schema.js';

export function createRiskRouter(deps: RiskDeps): Router {
  const router = Router();

  router.get(
    '/score',
    requireAuth(deps),
    requirePermission('risk:read'),
    validateQuery(riskQuerySchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const { customerId } = request.query as { customerId: string };
      response.status(200).json({
        data: await getLatestRiskScore(deps, user, customerId),
        requestId: request.requestId,
      });
    },
  );

  router.post(
    '/score',
    requireAuth(deps),
    requirePermission('risk:read'),
    validateBody(riskScoreSchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const result = await scoreRisk(
        deps,
        user,
        request.body as RiskSignalsInput,
        request.requestId,
      );
      response.status(200).json({ data: result, requestId: request.requestId });
    },
  );

  return router;
}
