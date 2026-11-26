import { loadConfig } from '../src/config/env.js';
import { runMigrations } from '../src/db/migrate.js';
import { resetSchema } from '../src/db/seed-data.js';
import { createPool } from '../src/lib/db.js';
import { createLogger } from '../src/lib/logger.js';
import { assertTestDatabase } from './assert-test-database.js';

/**
 * Runs once before the suite: rebuild the test database from the migrations.
 * This is the same path a reviewer follows, so a broken migration fails the
 * tests immediately instead of being discovered at submission time.
 */
export default async function setup(): Promise<void> {
  process.env.NODE_ENV = 'test';

  const config = loadConfig('test');
  assertTestDatabase(config.databaseUrl);

  const log = createLogger({ level: 'warn', service: 'test-setup' });
  const pool = createPool(config.databaseUrl);

  try {
    await resetSchema(pool);
    await runMigrations(pool, config.migrationsDir, log);
  } finally {
    await pool.end();
  }
}
