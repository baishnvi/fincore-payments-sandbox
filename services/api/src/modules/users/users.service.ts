import type { Pool } from 'pg';
import type { AppConfig } from '../../config/env.js';
import { withTransaction } from '../../lib/db.js';
import { AppError } from '../../lib/errors.js';
import { recordAudit } from '../audit/audit.repo.js';
import type { AuthenticatedUser } from '../identity/identity.types.js';
import { findUser, listUsers, updateUserStatus } from './users.repo.js';
import type { UserSummary } from './users.repo.js';

export interface UsersDeps {
  readonly pool: Pool;
  readonly config: AppConfig;
}

export async function getUsers(deps: UsersDeps): Promise<UserSummary[]> {
  return listUsers(deps.pool);
}

export async function getUser(deps: UsersDeps, id: string): Promise<UserSummary> {
  const user = await findUser(deps.pool, id);
  if (user === null) throw AppError.notFound('User not found');
  return user;
}

export async function changeUserStatus(
  deps: UsersDeps,
  actor: AuthenticatedUser,
  id: string,
  status: 'active' | 'locked' | 'disabled',
  requestId: string,
): Promise<UserSummary> {
  if (id === actor.id) throw AppError.forbidden('You cannot change your own status');
  return withTransaction(deps.pool, async (client) => {
    const before = await findUser(client, id);
    const updated = await updateUserStatus(client, id, status);
    if (updated === null) throw AppError.notFound('User not found');
    await recordAudit(client, {
      actorId: actor.id,
      actorRole: actor.role,
      action: 'users.status_changed',
      entityType: 'user',
      entityId: id,
      after: { before: before?.status ?? null, after: updated.status },
      requestId,
    });
    return updated;
  });
}
