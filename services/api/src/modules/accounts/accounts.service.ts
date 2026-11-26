import type { Pool } from 'pg';
import type { AppConfig } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import type { AuthenticatedUser } from '../identity/identity.types.js';
import { findAccount, listAccounts } from './accounts.repo.js';
import type { AccountRecord } from './accounts.repo.js';

export interface AccountsDeps {
  readonly pool: Pool;
  readonly config: AppConfig;
}

/** A customer may only ever see wallets linked to their own customer row. */
export function assertCustomerAccess(user: AuthenticatedUser, customerId: string): void {
  if (user.role === 'customer' && user.customerId !== customerId) {
    throw AppError.notFound('Account not found');
  }
}

export async function getAccounts(
  deps: AccountsDeps,
  user: AuthenticatedUser,
  requestedCustomerId: string | null,
): Promise<AccountRecord[]> {
  if (user.role === 'customer') {
    if (user.customerId === null) throw AppError.notFound('Account not found');
    if (requestedCustomerId !== null && requestedCustomerId !== user.customerId) {
      throw AppError.notFound('Account not found');
    }
    return listAccounts(deps.pool, user.customerId);
  }

  return listAccounts(deps.pool, requestedCustomerId);
}

export async function getAccount(
  deps: AccountsDeps,
  user: AuthenticatedUser,
  accountId: string,
): Promise<AccountRecord> {
  const account = await findAccount(deps.pool, accountId);
  if (account === null) throw AppError.notFound('Account not found');
  assertCustomerAccess(user, account.customerId);
  return account;
}
