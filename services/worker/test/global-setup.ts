import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { loadWorkerConfig } from '../src/config.js';

/**
 * Builds an isolated `worker_test` schema inside the configured test database.
 * Migrations are applied unchanged, so the worker exercises the real DDL, but
 * it never races the API suite's own reset of the public schema.
 */
export default async function setup(): Promise<void> {
  const config = loadWorkerConfig();
  const databaseName = config.databaseUrl.split('/').pop()?.split('?')[0] ?? '';
  if (!databaseName.includes('test')) {
    throw new Error(`Refusing to run worker tests against database "${databaseName}"`);
  }

  const pool = new Pool({ connectionString: config.databaseUrl, max: 1 });
  const client = await pool.connect();
  try {
    // pgcrypto belongs in public so dropping the isolated schema cannot remove it.
    await client.query('CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public');
    await client.query('DROP SCHEMA IF EXISTS worker_test CASCADE');
    await client.query('CREATE SCHEMA worker_test');
    await client.query('SET search_path TO worker_test, public');

    const migrationsDir = resolve(process.cwd(), '../../db/migrations');
    const files = (await readdir(migrationsDir))
      .filter((file) => /^\d{4}_[a-z0-9_]+\.sql$/.test(file))
      .sort();
    for (const file of files) {
      await client.query(await readFile(resolve(migrationsDir, file), 'utf8'));
    }
  } finally {
    client.release();
    await pool.end();
  }
}
