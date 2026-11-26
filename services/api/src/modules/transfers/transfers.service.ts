import { createHash } from 'node:crypto';
import { compareMoney } from '@fincore/shared';
import type { Money } from '@fincore/shared';
import type { Pool, PoolClient } from 'pg';
import type { AppConfig } from '../../config/env.js';
import { withTransaction } from '../../lib/db.js';
import { AppError } from '../../lib/errors.js';
import { fromDbAmount, parseMoneyInput } from '../../lib/money-db.js';
import { enqueueOutbox } from '../../lib/outbox.js';
import { recordAudit } from '../audit/audit.repo.js';
import { assertCustomerAccess } from '../accounts/accounts.service.js';
import { findBeneficiary } from '../beneficiaries/beneficiaries.repo.js';
import type { AuthenticatedUser } from '../identity/identity.types.js';
import {
  claimIdempotency,
  completeIdempotency,
  bumpVersions,
  findSystemAccount,
  lockWallet,
  postTransfer,
} from './transfers.repo.js';
import type { IdempotencyRow, LockedWallet, PostedTransfer } from './transfers.repo.js';

export interface TransfersDeps {
  readonly pool: Pool;
  readonly config: AppConfig;
}

export interface TransferInput {
  readonly fromAccountId: string;
  readonly toAccountId?: string;
  readonly beneficiaryId?: string;
  readonly amount: string;
  readonly currency: string;
  readonly idempotencyKey: string;
  readonly description?: string;
}

export interface TransferResult {
  /** The browser client calls this `id`; both names refer to the same row. */
  readonly id: string;
  readonly transactionId: string;
  readonly reference: string;
  readonly status: 'posted';
  readonly amount: string;
  readonly currency: string;
  readonly kind: 'transfer' | 'withdrawal';
  readonly fromAccountId: string;
  readonly toAccountId: string | null;
  readonly beneficiaryId: string | null;
  readonly version: number;
}

interface TransferTarget {
  readonly ledgerAccountId: string;
  readonly accountId: string | null;
  readonly kind: 'transfer' | 'withdrawal';
  readonly versionAccountId: string | null;
  readonly metadata: Record<string, unknown>;
}

export async function createTransfer(
  deps: TransfersDeps,
  user: AuthenticatedUser,
  input: TransferInput,
  requestId: string,
): Promise<TransferResult> {
  const amount = parseMoneyInput(input.amount, input.currency);
  const requestHash = hashRequest(input);

  return withTransaction(deps.pool, async (client) => {
    const existing = await claimIdempotency(client, {
      scope: 'transfers.create',
      userId: user.id,
      key: input.idempotencyKey,
      requestHash,
    });

    if (existing !== null) return replay(existing, requestHash);

    const result = await postValidatedTransfer(client, user, input, amount, requestId);
    await completeIdempotency(client, {
      scope: 'transfers.create',
      userId: user.id,
      key: input.idempotencyKey,
      response: result,
    });
    return result;
  });
}

function replay(existing: IdempotencyRow, requestHash: string): TransferResult {
  if (existing.requestHash !== requestHash) {
    throw AppError.conflict('Idempotency key was already used with a different request');
  }
  if (existing.status !== 'completed' || !isTransferResult(existing.response)) {
    throw AppError.conflict('A request with this idempotency key is still being processed');
  }
  return existing.response;
}

function isTransferResult(value: unknown): value is TransferResult {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.transactionId === 'string' &&
    typeof candidate.reference === 'string' &&
    candidate.status === 'posted' &&
    typeof candidate.amount === 'string'
  );
}

function hashRequest(input: TransferInput): string {
  const canonical = JSON.stringify({
    fromAccountId: input.fromAccountId,
    toAccountId: input.toAccountId ?? null,
    beneficiaryId: input.beneficiaryId ?? null,
    amount: input.amount,
    currency: input.currency,
    description: input.description ?? null,
  });
  return `sha256:${createHash('sha256').update(canonical).digest('hex')}`;
}

async function postValidatedTransfer(
  client: PoolClient,
  user: AuthenticatedUser,
  input: TransferInput,
  amount: Money,
  requestId: string,
): Promise<TransferResult> {
  const source = await lockWallet(client, input.fromAccountId);
  if (source === null) throw AppError.notFound('Source account not found');
  assertCustomerAccess(user, source.customerId);
  assertUsableWallet(source, amount);

  const target = await resolveTarget(client, source, input, amount);
  const posted = await postTransfer(client, {
    customerId: source.customerId,
    currency: amount.currency,
    amount,
    kind: target.kind,
    description: input.description ?? null,
    debitLedgerAccountId: source.ledgerAccountId,
    creditLedgerAccountId: target.ledgerAccountId,
    metadata: target.metadata,
  });

  await bumpVersions(
    client,
    [source.id, target.versionAccountId].filter((id): id is string => id !== null),
  );
  await recordTransferSideEffects(
    client,
    posted,
    source,
    target,
    input,
    user,
    amount.currency,
    requestId,
  );

  return {
    id: posted.id,
    transactionId: posted.id,
    reference: posted.reference,
    status: 'posted',
    amount: posted.ledgerBalance,
    currency: amount.currency,
    kind: target.kind,
    fromAccountId: source.id,
    toAccountId: target.accountId,
    beneficiaryId: input.beneficiaryId ?? null,
    version: source.version + 1,
  };
}

/** Event and audit rows are written in the same transaction as the posting. */
async function recordTransferSideEffects(
  client: PoolClient,
  posted: PostedTransfer,
  source: LockedWallet,
  target: TransferTarget,
  input: TransferInput,
  user: AuthenticatedUser,
  currency: string,
  requestId: string,
): Promise<void> {
  await enqueueOutbox(client, {
    aggregateType: 'transaction',
    aggregateId: posted.id,
    eventType: 'transfer.posted',
    payload: {
      transactionId: posted.id,
      reference: posted.reference,
      amount: posted.ledgerBalance,
      currency,
      customerId: source.customerId,
      actorUserId: user.id,
      toAccountId: target.accountId,
      beneficiaryId: input.beneficiaryId ?? null,
    },
  });
  await recordAudit(client, {
    actorId: user.id,
    actorRole: user.role,
    action: 'transfers.created',
    entityType: 'transaction',
    entityId: posted.id,
    after: {
      reference: posted.reference,
      amount: posted.ledgerBalance,
      currency,
      fromAccountId: source.id,
      toAccountId: target.accountId,
    },
    requestId,
  });
}

function assertUsableWallet(source: LockedWallet, amount: Money): void {
  if (source.status !== 'active') {
    throw AppError.conflict('Source account is not active');
  }
  if (source.currency !== amount.currency) {
    throw AppError.validation('Amount currency must match the source account');
  }
  const available = fromDbAmount(source.availableBalance, source.currency);
  if (compareMoney(available, amount) < 0) {
    throw AppError.conflict('Insufficient available balance');
  }
}

async function resolveTarget(
  client: PoolClient,
  source: LockedWallet,
  input: TransferInput,
  amount: Money,
): Promise<TransferTarget> {
  if (input.toAccountId !== undefined && input.beneficiaryId !== undefined) {
    throw AppError.validation('Choose an internal account or a beneficiary, not both');
  }
  if (input.toAccountId !== undefined)
    return internalTarget(client, source, input.toAccountId, amount);
  if (input.beneficiaryId !== undefined) {
    return externalTarget(client, source, input.beneficiaryId, amount);
  }
  throw AppError.validation('A destination account or beneficiary is required');
}

async function internalTarget(
  client: PoolClient,
  source: LockedWallet,
  toAccountId: string,
  amount: Money,
): Promise<TransferTarget> {
  if (toAccountId === source.id) throw AppError.validation('Source and destination must differ');
  const target = await lockWallet(client, toAccountId);
  if (target === null) throw AppError.notFound('Destination account not found');
  if (target.status !== 'active') throw AppError.conflict('Destination account is not active');
  if (target.currency !== amount.currency) {
    throw AppError.validation('Source and destination currencies must match');
  }
  return {
    ledgerAccountId: target.ledgerAccountId,
    accountId: target.id,
    kind: 'transfer',
    versionAccountId: target.id,
    metadata: { transferType: 'internal', toAccountId: target.id },
  };
}

async function externalTarget(
  client: PoolClient,
  source: LockedWallet,
  beneficiaryId: string,
  amount: Money,
): Promise<TransferTarget> {
  const beneficiary = await findBeneficiary(client, beneficiaryId, source.customerId);
  if (beneficiary === null) throw AppError.notFound('Beneficiary not found');
  if (beneficiary.status !== 'active') throw AppError.conflict('Beneficiary is not active');
  if (beneficiary.currency !== amount.currency) {
    throw AppError.validation('Beneficiary currency must match the amount');
  }
  const cash = await findSystemAccount(client, 'CASH.SETTLEMENT', amount.currency);
  if (cash === null) throw AppError.conflict('No settlement account for this currency');
  return {
    ledgerAccountId: cash.id,
    accountId: null,
    kind: 'withdrawal',
    versionAccountId: null,
    metadata: { transferType: 'external', beneficiaryId },
  };
}
