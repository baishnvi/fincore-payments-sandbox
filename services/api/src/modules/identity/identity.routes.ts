import type { Request, Response } from 'express';
import { Router } from 'express';
import { getAuth, requestMeta } from '../../http/context.js';
import { requireAuth } from '../../http/middleware/authenticate.js';
import { validateBody } from '../../http/middleware/validate.js';
import type { IdentityDeps } from './identity.service.js';
import {
  completeLogin,
  getProfile,
  logout,
  refreshTokens,
  startLogin,
  startStepUp,
  completeStepUp,
} from './identity.service.js';
import {
  loginSchema,
  mfaVerifySchema,
  refreshSchema,
  stepUpStartSchema,
  stepUpVerifySchema,
} from './identity.schema.js';

export function createIdentityRouter(deps: IdentityDeps): Router {
  const router = Router();

  router.post('/login', validateBody(loginSchema), async (request: Request, response: Response) => {
    const body = request.body as { email: string; password: string };
    const challenge = await startLogin(deps, { ...body, ...requestMeta(request) });
    response.status(200).json({ data: challenge, requestId: request.requestId });
  });

  router.post(
    '/mfa/verify',
    validateBody(mfaVerifySchema),
    async (request: Request, response: Response) => {
      const body = request.body as { challengeId: string; code: string };
      const tokens = await completeLogin(deps, { ...body, ...requestMeta(request) });
      response.status(200).json({ data: tokens, requestId: request.requestId });
    },
  );

  router.post(
    '/refresh',
    validateBody(refreshSchema),
    async (request: Request, response: Response) => {
      const body = request.body as { refreshToken: string };
      const tokens = await refreshTokens(deps, {
        refreshToken: body.refreshToken,
        ...requestMeta(request),
      });
      response.status(200).json({ data: tokens, requestId: request.requestId });
    },
  );

  router.get('/me', requireAuth(deps), async (request: Request, response: Response) => {
    const { user } = getAuth(request);
    const profile = await getProfile(deps, user.id);
    response.status(200).json({ data: profile, requestId: request.requestId });
  });

  router.post('/logout', requireAuth(deps), async (request: Request, response: Response) => {
    const { user, session } = getAuth(request);
    await logout(deps, { sessionId: session.id, user, requestId: request.requestId });
    response.status(204).end();
  });

  router.post(
    '/step-up/start',
    requireAuth(deps),
    validateBody(stepUpStartSchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const body = request.body as { password: string };
      const challenge = await startStepUp(deps, {
        user,
        password: body.password,
        ...requestMeta(request),
      });
      response.status(200).json({ data: challenge, requestId: request.requestId });
    },
  );

  router.post(
    '/step-up/verify',
    requireAuth(deps),
    validateBody(stepUpVerifySchema),
    async (request: Request, response: Response) => {
      const { user, session } = getAuth(request);
      const body = request.body as { challengeId: string; code: string };
      const result = await completeStepUp(deps, {
        user,
        sessionId: session.id,
        challengeId: body.challengeId,
        code: body.code,
        requestId: request.requestId,
      });
      response.status(200).json({ data: result, requestId: request.requestId });
    },
  );

  return router;
}
