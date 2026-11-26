import type { Request, Response } from 'express';
import { Router } from 'express';
import { getAuth } from '../../http/context.js';
import { requireAuth, requirePermission } from '../../http/middleware/authenticate.js';
import { validateBody, validateParams } from '../../http/middleware/validate.js';
import { changeUserStatus, getUser, getUsers } from './users.service.js';
import type { UsersDeps } from './users.service.js';
import { userIdSchema, userStatusSchema } from './users.schema.js';

export function createUsersRouter(deps: UsersDeps): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth(deps),
    requirePermission('users:manage'),
    async (_request: Request, response: Response) => {
      response.status(200).json({ data: await getUsers(deps), requestId: _request.requestId });
    },
  );

  router.get(
    '/:userId',
    requireAuth(deps),
    requirePermission('users:manage'),
    validateParams(userIdSchema),
    async (request: Request, response: Response) => {
      const { userId } = request.params as { userId: string };
      response
        .status(200)
        .json({ data: await getUser(deps, userId), requestId: request.requestId });
    },
  );

  router.patch(
    '/:userId/status',
    requireAuth(deps),
    requirePermission('users:manage'),
    validateParams(userIdSchema),
    validateBody(userStatusSchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const { userId } = request.params as { userId: string };
      const { status } = request.body as { status: 'active' | 'locked' | 'disabled' };
      const updated = await changeUserStatus(deps, user, userId, status, request.requestId);
      response.status(200).json({ data: updated, requestId: request.requestId });
    },
  );

  return router;
}
