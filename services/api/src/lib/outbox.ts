import { query } from './db.js';
import type { Queryable } from './db.js';

/**
 * Transactional outbox. Callers insert an event using the SAME database client
 * as the business write, so a notification can never describe work that rolled
 * back. The worker is the only component that publishes rows from here.
 */
export async function enqueueOutbox(
  db: Queryable,
  input: {
    aggregateType: string;
    aggregateId: string;
    eventType: string;
    payload: Record<string, unknown>;
  },
): Promise<void> {
  await query(
    db,
    `INSERT INTO outbox_events (aggregate_type, aggregate_id, event_type, payload)
     VALUES ($1, $2, $3, $4::jsonb)`,
    [input.aggregateType, input.aggregateId, input.eventType, JSON.stringify(input.payload)],
  );
}
