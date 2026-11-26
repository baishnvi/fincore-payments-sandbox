import type { Request, Response } from 'express';
import { Router } from 'express';
import { getAuth } from '../../http/context.js';
import { requireAuth, requirePermission } from '../../http/middleware/authenticate.js';
import { validateBody, validateParams } from '../../http/middleware/validate.js';
import { addBeneficiary, getBeneficiaries, getBeneficiary } from './beneficiaries.service.js';
import type { BeneficiariesDeps } from './beneficiaries.service.js';
import { beneficiaryIdSchema, createBeneficiarySchema } from './beneficiaries.schema.js';
import type { CreateBeneficiaryInput } from './beneficiaries.service.js';

export function createBeneficiariesRouter(deps: BeneficiariesDeps): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth(deps),
    requirePermission('beneficiaries:manage'),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      response
        .status(200)
        .json({ data: await getBeneficiaries(deps, user), requestId: request.requestId });
    },
  );

  router.post(
    '/',
    requireAuth(deps),
    requirePermission('beneficiaries:manage'),
    validateBody(createBeneficiarySchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const beneficiary = await addBeneficiary(
        deps,
        user,
        request.body as CreateBeneficiaryInput,
        request.requestId,
      );
      response.status(201).json({ data: beneficiary, requestId: request.requestId });
    },
  );

  router.get(
    '/:beneficiaryId',
    requireAuth(deps),
    requirePermission('beneficiaries:manage'),
    validateParams(beneficiaryIdSchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const { beneficiaryId } = request.params as { beneficiaryId: string };
      response.status(200).json({
        data: await getBeneficiary(deps, user, beneficiaryId),
        requestId: request.requestId,
      });
    },
  );

  return router;
}
