import { query } from '../../lib/db.js';
import type { Queryable } from '../../lib/db.js';

/**
 * Append-only audit trail.
 *
 * Every security-relevant action writes one row: who did it, what happened,
 * which record was affected and which request caused it. The table refuses
 * UPDATE and DELETE (see 0002_ledger_guards.sql).
 */

export interface AuditEvent {
  readonly actorId?: string | null;
  readonly actorRole?: string | null;
  readonly action: string;
  readonly entityType: string;
  readonly entityId?: string | null;
  readonly after?: unknown;
  readonly requestId?: string | null;
}

export async function recordAudit(db: Queryable, event: AuditEvent): Promise<void> {
  await query(
    db,
    `INSERT INTO audit_log (actor_id, actor_role, action, entity_type, entity_id, after, request_id)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
    [
      event.actorId ?? null,
      event.actorRole ?? null,
      event.action,
      event.entityType,
      event.entityId ?? null,
      event.after === undefined ? null : JSON.stringify(event.after),
      event.requestId ?? null,
    ],
  );
}
