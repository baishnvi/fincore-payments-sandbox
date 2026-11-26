import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { AppConfig } from '../../config/env.js';
import { withTransaction } from '../../lib/db.js';
import { AppError } from '../../lib/errors.js';
import { enqueueOutbox } from '../../lib/outbox.js';
import { recordAudit } from '../audit/audit.repo.js';
import type { AuthenticatedUser } from '../identity/identity.types.js';
import { findTransactionDetail } from '../transactions/transactions.repo.js';
import {
  createProviderPayment,
  findPaymentByProviderId,
  findProviderPayment,
  listNotifications,
  listProviderPayments,
  recordWebhook,
  updateProviderPaymentStatus,
} from './integrations.repo.js';
import type {
  NotificationRecord,
  ProviderPaymentRecord,
  ProviderPaymentStatus,
  WebhookRecord,
} from './integrations.repo.js';
import { createSettlement, listSettlements, reconcileProvider } from './settlements.repo.js';
import type { ReconciliationResult, SettlementRecord } from './settlements.repo.js';
import { parseMoneyInput, toDbAmount } from '../../lib/money-db.js';

export interface IntegrationsDeps {
  readonly pool: Pool;
  readonly config: AppConfig;
}

export interface InitiatePaymentInput {
  readonly transactionId: string;
  readonly provider: string;
  readonly providerPaymentId?: string;
  readonly idempotencyKey: string;
}

export interface WebhookInput {
  readonly provider: string;
  readonly eventId: string;
  readonly signature: string;
  readonly rawBody: string;
  readonly payload: Record<string, unknown>;
}

export async function initiatePayment(
  deps: IntegrationsDeps,
  user: AuthenticatedUser,
  input: InitiatePaymentInput,
  requestId: string,
): Promise<ProviderPaymentRecord> {
  const transaction = await findTransactionDetail(deps.pool, input.transactionId);
  if (transaction === null) throw AppError.notFound('Transaction not found');
  if (user.role === 'customer' && transaction.customerId !== user.customerId) {
    throw AppError.notFound('Transaction not found');
  }
  if (transaction.status !== 'posted') {
    throw AppError.conflict('Only a posted transaction can start a provider payment');
  }

  return withTransaction(deps.pool, async (client) => {
    const amount = parseMoneyInput(transaction.amount, transaction.currency);
    const payment = await createProviderPayment(client, {
      transactionId: transaction.id,
      provider: input.provider,
      providerPaymentId: input.providerPaymentId ?? randomUUID(),
      idempotencyKey: input.idempotencyKey,
      amount: toDbAmount(amount),
      currency: transaction.currency,
      rawPayload: { source: 'api', transactionId: transaction.id },
    });

    await enqueueOutbox(client, {
      aggregateType: 'provider_payment',
      aggregateId: payment.id,
      eventType: 'payment.requested',
      payload: {
        paymentId: payment.id,
        transactionId: transaction.id,
        provider: payment.provider,
        amount: payment.amount,
        currency: payment.currency,
        actorUserId: user.id,
      },
    });
    await recordAudit(client, {
      actorId: user.id,
      actorRole: user.role,
      action: 'payments.initiated',
      entityType: 'provider_payment',
      entityId: payment.id,
      after: { provider: payment.provider, transactionId: transaction.id },
      requestId,
    });
    return payment;
  });
}

export async function receiveWebhook(
  deps: IntegrationsDeps,
  input: WebhookInput,
): Promise<WebhookRecord> {
  const valid = verifySignature(deps.config.providerWebhookSecret, input.rawBody, input.signature);
  if (!valid) throw AppError.unauthorized('Invalid provider signature');

  return withTransaction(deps.pool, async (client) => {
    const webhook = await recordWebhook(client, {
      provider: input.provider,
      eventId: input.eventId,
      signatureValid: true,
      payload: input.payload,
    });
    await applyWebhookStatus(client, input);
    return webhook;
  });
}

function verifySignature(secret: string, body: string, header: string): boolean {
  const expected = createHmac('sha256', secret).update(body).digest();
  const suppliedHex = header.startsWith('sha256=') ? header.slice(7) : header;
  if (!/^[0-9a-f]{64}$/i.test(suppliedHex)) return false;
  const supplied = Buffer.from(suppliedHex, 'hex');
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

async function applyWebhookStatus(client: PoolClient, input: WebhookInput): Promise<void> {
  const paymentId = readString(input.payload.paymentId);
  const status = readString(input.payload.status);
  if (paymentId === null || status === null) return;
  if (!isProviderStatus(status)) return;

  const payment = await findPaymentByProviderId(client, input.provider, paymentId);
  if (payment === null) return;
  await updateProviderPaymentStatus(client, payment.id, status);
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function isProviderStatus(value: string): value is ProviderPaymentStatus {
  return ['pending', 'authorized', 'captured', 'failed', 'refunded'].includes(value);
}

export async function getPayments(
  deps: IntegrationsDeps,
  transactionId: string | null,
): Promise<ProviderPaymentRecord[]> {
  return listProviderPayments(deps.pool, transactionId);
}

export async function getPayment(
  deps: IntegrationsDeps,
  id: string,
): Promise<ProviderPaymentRecord> {
  const payment = await findProviderPayment(deps.pool, id);
  if (payment === null) throw AppError.notFound('Provider payment not found');
  return payment;
}

export async function getNotifications(
  deps: IntegrationsDeps,
  userId: string | null,
): Promise<NotificationRecord[]> {
  return listNotifications(deps.pool, userId);
}

export async function addSettlement(
  deps: IntegrationsDeps,
  input: {
    provider: string;
    providerSettlementId: string;
    amount: string;
    currency: string;
    settledAt: string;
  },
): Promise<SettlementRecord> {
  const date = new Date(input.settledAt);
  if (Number.isNaN(date.getTime())) throw AppError.validation('settledAt must be an ISO date');
  const amount = parseMoneyInput(input.amount, input.currency);
  return withTransaction(deps.pool, async (client) => {
    const settlement = await createSettlement(client, {
      provider: input.provider,
      providerSettlementId: input.providerSettlementId,
      amount,
      settledAt: date,
    });
    await recordAudit(client, {
      actorId: null,
      actorRole: 'integration',
      action: 'settlements.recorded',
      entityType: 'settlement',
      entityId: settlement.id,
      after: { provider: settlement.provider, amount: settlement.amount },
      requestId: null,
    });
    return settlement;
  });
}

export async function getSettlements(
  deps: IntegrationsDeps,
  provider: string | null,
): Promise<SettlementRecord[]> {
  return listSettlements(deps.pool, provider);
}

export async function reconcile(
  deps: IntegrationsDeps,
  input: { provider: string; periodStart: string; periodEnd: string },
): Promise<ReconciliationResult> {
  const start = new Date(input.periodStart);
  const end = new Date(input.periodEnd);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    throw AppError.validation('A valid period with periodEnd after periodStart is required');
  }
  return reconcileProvider(deps.pool, {
    provider: input.provider,
    periodStart: start,
    periodEnd: end,
  });
}
