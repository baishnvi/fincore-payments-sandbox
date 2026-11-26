import { Pool } from 'pg';
import type { PoolClient, QueryResultRow } from 'pg';

/**
 * A thin, typed layer over node-postgres.
 *
 * There is no ORM here on purpose: the ledger is the product, and its queries
 * are written as SQL that a reviewer can read. Every query in the codebase goes
 * through `query()` or `withTransaction()`, so timeouts and error handling are
 * applied consistently.
 */

export type Queryable = Pick<Pool, 'query'>;

export function createPool(connectionString: string): Pool {
  return new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    statement_timeout: 15_000,
    application_name: 'fincore-api',
  });
}

/** Runs a parameterised query and returns typed rows. */
export async function query<Row extends QueryResultRow>(
  db: Queryable,
  sql: string,
  params: readonly unknown[] = [],
): Promise<Row[]> {
  const result = await db.query<Row>(sql, params as unknown[]);
  return result.rows;
}

/**
 * Runs `work` inside a database transaction.
 *
 * COMMIT is where deferred constraints fire, so a failure to commit rolls back
 * and surfaces the same way as a failure inside `work`.
 */
export async function withTransaction<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
