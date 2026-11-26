import express from 'express';
import './context.js';
import type { Pool } from 'pg';
import { errorHandler, notFound } from './middleware/error-handler.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { createAccountsRouter } from '../modules/accounts/accounts.routes.js';
import { createBeneficiariesRouter } from '../modules/beneficiaries/beneficiaries.routes.js';
import { createDisputesRouter } from '../modules/disputes/disputes.routes.js';
import { createIdentityRouter } from '../modules/identity/identity.routes.js';
import { createIntegrationsRouter } from '../modules/integrations/integrations.routes.js';
import { createOpsRouter } from '../modules/ops/ops.routes.js';
import { createRiskRouter } from '../modules/risk/risk.routes.js';
import { createTransactionsRouter } from '../modules/transactions/transactions.routes.js';
import { createTransfersRouter } from '../modules/transfers/transfers.routes.js';
import { createUsersRouter } from '../modules/users/users.routes.js';
import type { AppConfig } from '../config/env.js';
import type { Logger } from '../lib/logger.js';

/**
 * Next.js may move to another port when 3000 is busy (3001, 3002, ...), and a
 * developer may open the app through either hostname. Allow any loopback port
 * instead of hard-coding two, otherwise login fails with an opaque CORS error.
 */
const LOOPBACK_ORIGIN = /^http:\/\/(?:localhost|127\.0\.0\.1):\d{2,5}$/;

function createCorsMiddleware(): express.RequestHandler {
  return (request, response, next) => {
    const origin = request.headers.origin;

    if (origin !== undefined && LOOPBACK_ORIGIN.test(origin)) {
      response.setHeader('access-control-allow-origin', origin);
      response.setHeader('vary', 'Origin');
      response.setHeader('access-control-allow-methods', 'GET, POST, PATCH, OPTIONS');
      response.setHeader(
        'access-control-allow-headers',
        'content-type, authorization, x-request-id',
      );
    }

    if (request.method === 'OPTIONS') {
      response.status(204).end();
      return;
    }

    next();
  };
}

export interface AppDependencies {
  readonly pool: Pool;
  readonly config: AppConfig;
  readonly logger: Logger;
}

export function createApp(deps: AppDependencies): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(createCorsMiddleware());
  app.use(requestIdMiddleware);
  app.use(
    express.json({
      limit: '64kb',
      // Webhook signatures are computed over the exact bytes received. The raw
      // string is kept only for that check and never logged or persisted as-is.
      verify: (request, _response, buffer) => {
        (request as express.Request).rawBody = buffer.toString('utf8');
      },
    }),
  );

  app.get('/health', (_request, response) => {
    response.status(200).json({ status: 'ok' });
  });

  app.get('/ready', async (_request, response, next) => {
    try {
      await deps.pool.query('SELECT 1');
      response.status(200).json({ status: 'ready' });
    } catch (error) {
      next(error);
    }
  });

  const routes: ReadonlyArray<[string, express.Router]> = [
    ['/auth', createIdentityRouter(deps)],
    ['/accounts', createAccountsRouter(deps)],
    ['/beneficiaries', createBeneficiariesRouter(deps)],
    ['/transfers', createTransfersRouter(deps)],
    ['/transactions', createTransactionsRouter(deps)],
    ['/disputes', createDisputesRouter(deps)],
    ['/integrations', createIntegrationsRouter(deps)],
    ['/risk', createRiskRouter(deps)],
    ['/users', createUsersRouter(deps)],
    ['/ops', createOpsRouter(deps)],
  ];

  for (const [path, router] of routes) {
    app.use(path, router);
    app.use(`/v1${path}`, router);
  }

  app.use(notFound);
  app.use(errorHandler(deps.logger));

  return app;
}
