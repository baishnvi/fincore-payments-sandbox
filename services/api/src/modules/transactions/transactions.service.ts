import type { Pool } from 'pg';
import type { AppConfig } from '../../config/env.js';
import { withTransaction } from '../../lib/db.js';
import { AppError } from '../../lib/errors.js';
import type { Logger } from '../../lib/logger.js';
import { recordAudit } from '../audit/audit.repo.js';
import { assertCustomerAccess, getAccount } from '../accounts/accounts.service.js';
import {
  findTransactionById,
  findTransactionDetail,
  getAccountStatement,
  listTransactions,
  confirmTransaction as confirmTransactionRow,
} from './transactions.repo.js';
import type { StatementLine, TransactionDetail, TransactionRecord } from './transactions.repo.js';
import type { AuthenticatedUser } from '../identity/identity.types.js';

export interface TransactionsDeps {
  readonly pool: Pool;
  readonly config: AppConfig;
  readonly logger: Logger;
}

export async function confirmTransaction(
  deps: TransactionsDeps,
  input: { transactionId: string; user: AuthenticatedUser; requestId: string },
): Promise<TransactionRecord> {
  return withTransaction(deps.pool, async (client) => {
    const updated = await confirmTransactionRow(client, input.transactionId, input.user.id);
    if (updated === null) {
      const existing = await findTransactionById(client, input.transactionId);
      if (existing === null) throw AppError.notFound('Transaction not found');
      throw AppError.conflict('Transaction is not pending or has already been confirmed');
    }

    await recordAudit(client, {
      actorId: input.user.id,
      actorRole: input.user.role,
      action: 'transactions.confirmed',
      entityType: 'transaction',
      entityId: updated.id,
      after: { confirmedBy: updated.confirmedBy, confirmedAt: updated.confirmedAt },
      requestId: input.requestId,
    });

    return updated;
  });
}

export async function listUserTransactions(
  deps: TransactionsDeps,
  user: AuthenticatedUser,
  requestedCustomerId: string | null,
): Promise<TransactionDetail[]> {
  if (user.role === 'customer') {
    if (user.customerId === null) throw AppError.notFound('Transaction not found');
    if (requestedCustomerId !== null && requestedCustomerId !== user.customerId) {
      throw AppError.notFound('Transaction not found');
    }
    return listTransactions(deps.pool, user.customerId);
  }
  return listTransactions(deps.pool, requestedCustomerId);
}

export async function getUserTransaction(
  deps: TransactionsDeps,
  user: AuthenticatedUser,
  transactionId: string,
): Promise<TransactionDetail> {
  const transaction = await findTransactionDetail(deps.pool, transactionId);
  if (transaction === null) throw AppError.notFound('Transaction not found');
  if (user.role === 'customer' && transaction.customerId !== user.customerId) {
    throw AppError.notFound('Transaction not found');
  }
  return transaction;
}

export async function getStatement(
  deps: TransactionsDeps,
  user: AuthenticatedUser,
  accountId: string,
): Promise<StatementLine[]> {
  const account = await getAccount(deps, user, accountId);
  assertCustomerAccess(user, account.customerId);
  return getAccountStatement(deps.pool, accountId);
}
