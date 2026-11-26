import type { Request, Response } from 'express';
import { Router } from 'express';
import { getAuth } from '../../http/context.js';
import { requireAuth, requirePermission } from '../../http/middleware/authenticate.js';
import { validateBody } from '../../http/middleware/validate.js';
import { createTransfer } from './transfers.service.js';
import type { TransfersDeps, TransferInput } from './transfers.service.js';
import { createTransferSchema } from './transfers.schema.js';

export function createTransfersRouter(deps: TransfersDeps): Router {
  const router = Router();

  router.post(
    '/',
    requireAuth(deps),
    requirePermission('transfers:create'),
    validateBody(createTransferSchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const result = await createTransfer(
        deps,
        user,
        request.body as TransferInput,
        request.requestId,
      );
      response.status(201).json({ data: result, requestId: request.requestId });
    },
  );

  return router;
}
