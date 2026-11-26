import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { withTransaction } from '../lib/db.js';

/**
 * Emptying the database is only ever used by the test suite and by `db:reset`.
 * Dropping the schema rather than deleting rows also proves that the migrations
 * can build the database from nothing - which is the first acceptance criterion
 * for every assessment.
 */
export async function resetSchema(pool: Pool): Promise<void> {
  await pool.query('DROP SCHEMA IF EXISTS public CASCADE');
  await pool.query('CREATE SCHEMA public');
}

export async function runSeedFiles(pool: Pool, seedsDir: string): Promise<string[]> {
  const entries = (await readdir(seedsDir)).filter((entry) => entry.endsWith('.sql')).sort();

  for (const entry of entries) {
    const sql = await readFile(join(seedsDir, entry), 'utf8');
    await withTransaction(pool, async (client) => {
      await client.query(sql);
    });
  }

  return entries;
}
