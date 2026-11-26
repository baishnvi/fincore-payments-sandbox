import type { Request, Response } from 'express';
import { Router } from 'express';
import { getAuth } from '../../http/context.js';
import { requireAuth, requirePermission } from '../../http/middleware/authenticate.js';
import { validateBody, validateParams, validateQuery } from '../../http/middleware/validate.js';
import {
  addSettlement,
  getNotifications,
  getPayment,
  getPayments,
  getSettlements,
  initiatePayment,
  receiveWebhook,
  reconcile,
} from './integrations.service.js';
import type { InitiatePaymentInput, IntegrationsDeps } from './integrations.service.js';
import {
  initiatePaymentSchema,
  notificationQuerySchema,
  paymentIdSchema,
  paymentQuerySchema,
  reconciliationQuerySchema,
  settlementQuerySchema,
  settlementSchema,
  webhookSchema,
} from './integrations.schema.js';

export function createIntegrationsRouter(deps: IntegrationsDeps): Router {
  const router = Router();

  router.post(
    '/payments',
    requireAuth(deps),
    requirePermission('payments:manage'),
    validateBody(initiatePaymentSchema),
    async (request: Request, response: Response) => {
      const { user } = getAuth(request);
      const payment = await initiatePayment(
        deps,
        user,
        request.body as InitiatePaymentInput,
        request.requestId,
      );
      response.status(201).json({ data: payment, requestId: request.requestId });
    },
  );

  router.get(
    '/payments',
    requireAuth(deps),
    requirePermission('payments:manage'),
    validateQuery(paymentQuerySchema),
    async (request: Request, response: Response) => {
      const query = request.query as { transactionId?: string };
      response.status(200).json({
        data: await getPayments(deps, query.transactionId ?? null),
        requestId: request.requestId,
      });
    },
  );

  router.get(
    '/payments/:paymentId',
    requireAuth(deps),
    requirePermission('payments:manage'),
    validateParams(paymentIdSchema),
    async (request: Request, response: Response) => {
      const { paymentId } = request.params as { paymentId: string };
      response
        .status(200)
        .json({ data: await getPayment(deps, paymentId), requestId: request.requestId });
    },
  );

  router.post(
    '/webhooks',
    validateBody(webhookSchema),
    async (request: Request, response: Response) => {
      const body = request.body as {
        provider: string;
        eventId: string;
        payload: Record<string, unknown>;
      };
      const signature = request.header('x-provider-signature') ?? '';
      const webhook = await receiveWebhook(deps, {
        provider: body.provider,
        eventId: body.eventId,
        signature,
        rawBody: request.rawBody ?? JSON.stringify(body),
        payload: body.payload,
      });
      response.status(200).json({ data: webhook, requestId: request.requestId });
    },
  );

  router.get(
    '/notifications',
    requireAuth(deps),
    requirePermission('notifications:read'),
    validateQuery(notificationQuerySchema),
    async (request: Request, response: Response) => {
      const query = request.query as { userId?: string };
      response.status(200).json({
        data: await getNotifications(deps, query.userId ?? null),
        requestId: request.requestId,
      });
    },
  );

  router.post(
    '/settlements',
    requireAuth(deps),
    requirePermission('settlements:manage'),
    validateBody(settlementSchema),
    async (request: Request, response: Response) => {
      const settlement = await addSettlement(
        deps,
        request.body as {
          provider: string;
          providerSettlementId: string;
          amount: string;
          currency: string;
          settledAt: string;
        },
      );
      response.status(201).json({ data: settlement, requestId: request.requestId });
    },
  );

  router.get(
    '/settlements',
    requireAuth(deps),
    requirePermission('settlements:manage'),
    validateQuery(settlementQuerySchema),
    async (request: Request, response: Response) => {
      const query = request.query as { provider?: string };
      response.status(200).json({
        data: await getSettlements(deps, query.provider ?? null),
        requestId: request.requestId,
      });
    },
  );

  router.post(
    '/reconciliation',
    requireAuth(deps),
    requirePermission('settlements:manage'),
    validateQuery(reconciliationQuerySchema),
    async (request: Request, response: Response) => {
      const query = request.query as { provider: string; periodStart: string; periodEnd: string };
      response.status(200).json({
        data: await reconcile(deps, query),
        requestId: request.requestId,
      });
    },
  );

  return router;
}
