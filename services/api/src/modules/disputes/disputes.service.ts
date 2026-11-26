import type { Pool } from 'pg';
import type { AppConfig } from '../../config/env.js';
import { withTransaction } from '../../lib/db.js';
import { AppError } from '../../lib/errors.js';
import { recordAudit } from '../audit/audit.repo.js';
import { findTransactionDetail } from '../transactions/transactions.repo.js';
import { enqueueOutbox } from '../../lib/outbox.js';
import type { AuthenticatedUser } from '../identity/identity.types.js';
import {
  addDisputeMessage,
  createDispute,
  findDispute,
  listDisputeMessages,
  listDisputes,
  updateDispute,
} from './disputes.repo.js';
import type { DisputeMessageRecord, DisputeRecord, DisputeStatus } from './disputes.repo.js';

export interface DisputesDeps {
  readonly pool: Pool;
  readonly config: AppConfig;
}

export interface CreateDisputeInput {
  readonly transactionId: string;
  readonly reason: string;
  readonly details: string;
}

export interface UpdateDisputeInput {
  readonly status: DisputeStatus;
  readonly resolution: string | null;
  readonly message?: string;
}

function visibleCustomerId(user: AuthenticatedUser, requested: string | null): string | null {
  if (user.role === 'customer') {
    if (user.customerId === null) throw AppError.notFound('Dispute not found');
    if (requested !== null && requested !== user.customerId)
      throw AppError.notFound('Dispute not found');
    return user.customerId;
  }
  return requested;
}

function assertCanView(user: AuthenticatedUser, dispute: DisputeRecord): void {
  if (user.role === 'customer' && dispute.customerId !== user.customerId) {
    throw AppError.notFound('Dispute not found');
  }
}

export async function getDisputes(
  deps: DisputesDeps,
  user: AuthenticatedUser,
  requestedCustomerId: string | null,
  status: DisputeStatus | null,
): Promise<DisputeRecord[]> {
  return listDisputes(deps.pool, visibleCustomerId(user, requestedCustomerId), status);
}

export async function openDispute(
  deps: DisputesDeps,
  user: AuthenticatedUser,
  input: CreateDisputeInput,
  requestId: string,
): Promise<DisputeRecord> {
  const customerId = user.customerId;
  if (user.role !== 'customer' || customerId === null) {
    throw AppError.forbidden('Only the customer on a transaction may open a dispute');
  }
  const transaction = await findTransactionDetail(deps.pool, input.transactionId);
  if (transaction === null || transaction.customerId !== customerId) {
    throw AppError.notFound('Transaction not found');
  }

  return withTransaction(deps.pool, async (client) => {
    const dispute = await createDispute(client, {
      transactionId: input.transactionId,
      customerId,
      reason: input.reason,
      details: input.details,
    });
    await enqueueOutbox(client, {
      aggregateType: 'dispute',
      aggregateId: dispute.id,
      eventType: 'dispute.opened',
      payload: {
        disputeId: dispute.id,
        transactionId: dispute.transactionId,
        customerId: dispute.customerId,
        actorUserId: user.id,
        reason: dispute.reason,
      },
    });
    await recordAudit(client, {
      actorId: user.id,
      actorRole: user.role,
      action: 'disputes.opened',
      entityType: 'dispute',
      entityId: dispute.id,
      after: { transactionId: dispute.transactionId, reason: dispute.reason },
      requestId,
    });
    return dispute;
  });
}

export async function getDispute(
  deps: DisputesDeps,
  user: AuthenticatedUser,
  disputeId: string,
): Promise<{ dispute: DisputeRecord; messages: DisputeMessageRecord[] }> {
  const dispute = await findDispute(deps.pool, disputeId);
  if (dispute === null) throw AppError.notFound('Dispute not found');
  assertCanView(user, dispute);
  return { dispute, messages: await listDisputeMessages(deps.pool, disputeId) };
}

export async function changeDispute(
  deps: DisputesDeps,
  user: AuthenticatedUser,
  disputeId: string,
  input: UpdateDisputeInput,
  requestId: string,
): Promise<DisputeRecord> {
  assertResolution(input.status, input.resolution);
  return withTransaction(deps.pool, async (client) => {
    const updated = await updateDispute(client, disputeId, input.status, input.resolution);
    if (updated === null) throw AppError.notFound('Dispute not found or already closed');
    if (input.message !== undefined) {
      await addDisputeMessage(client, {
        disputeId,
        authorUserId: user.id,
        body: input.message,
      });
    }
    await recordAudit(client, {
      actorId: user.id,
      actorRole: user.role,
      action: 'disputes.updated',
      entityType: 'dispute',
      entityId: disputeId,
      after: { status: updated.status, resolution: updated.resolution },
      requestId,
    });
    return updated;
  });
}

function assertResolution(status: DisputeStatus, resolution: string | null): void {
  const closed = status === 'resolved' || status === 'rejected';
  if (closed && (resolution === null || resolution.trim().length < 10)) {
    throw AppError.validation('A resolution of at least 10 characters is required');
  }
  if (!closed && resolution !== null) {
    throw AppError.validation('Resolution is only allowed on a closed dispute');
  }
}
