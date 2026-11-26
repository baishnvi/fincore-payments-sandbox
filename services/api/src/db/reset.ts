import { loadConfig } from '../config/env.js';
import { createPool } from '../lib/db.js';
import { createLogger } from '../lib/logger.js';
import { runMigrations } from './migrate.js';
import { resetSchema } from './seed-data.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const log = createLogger({ level: config.logLevel, service: 'db-reset' });
  const pool = createPool(config.databaseUrl);

  try {
    log.warn('dropping schema public', {
      database: config.databaseUrl.replace(/:[^:@/]+@/, ':***@'),
    });
    await resetSchema(pool);
    await runMigrations(pool, config.migrationsDir, log);
    log.info('database reset complete');
  } finally {
    await pool.end();
  }
}

await main();
