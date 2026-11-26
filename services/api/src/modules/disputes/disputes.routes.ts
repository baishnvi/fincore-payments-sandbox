import type { Request, Response } from 'express';
import { Router } from 'express';
import { getAuth } from '../../http/context.js';
import { requireAuth, requirePermission } from '../../http/middleware/authenticate.js';
import { validateBody, validateParams, validateQuery } from '../../http/middleware/validate.js';
import { changeDispute, getDispute, getDisputes, openDispute } from './disputes.service.js';
import type { CreateDisputeInput, DisputesDeps, UpdateDisputeInput } from './disputes.service.js';
import type { DisputeStatus } from './disputes.repo.js';
import {
  createDisputeSchema,
  disputeIdSchema,
  disputeQuerySchema,
  updateDisputeSchema,
} from './disputes.schema.js';

export function createDisputesRouter(deps: DisputesDeps): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth(deps),
    requirePermission('disputes:read'),
    validateQuery(disputeQuerySchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const query = request.query as { customerId?: string; status?: DisputeStatus };
      response.status(200).json({
        data: await getDisputes(deps, user, query.customerId ?? null, query.status ?? null),
        requestId: request.requestId,
      });
    },
  );

  router.post(
    '/',
    requireAuth(deps),
    requirePermission('disputes:create'),
    validateBody(createDisputeSchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const dispute = await openDispute(
        deps,
        user,
        request.body as CreateDisputeInput,
        request.requestId,
      );
      response.status(201).json({ data: dispute, requestId: request.requestId });
    },
  );

  router.get(
    '/:disputeId',
    requireAuth(deps),
    requirePermission('disputes:read'),
    validateParams(disputeIdSchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const { disputeId } = request.params as { disputeId: string };
      response
        .status(200)
        .json({ data: await getDispute(deps, user, disputeId), requestId: request.requestId });
    },
  );

  router.patch(
    '/:disputeId',
    requireAuth(deps),
    requirePermission('disputes:update'),
    validateParams(disputeIdSchema),
    validateBody(updateDisputeSchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const { disputeId } = request.params as { disputeId: string };
      const dispute = await changeDispute(
        deps,
        user,
        disputeId,
        request.body as UpdateDisputeInput,
        request.requestId,
      );
      response.status(200).json({ data: dispute, requestId: request.requestId });
    },
  );

  return router;
}
