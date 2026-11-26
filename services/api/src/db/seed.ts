import { loadConfig } from '../config/env.js';
import { createPool } from '../lib/db.js';
import { createLogger } from '../lib/logger.js';
import { runSeedFiles } from './seed-data.js';
import { seedDemoUsers } from './seed-users.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const log = createLogger({ level: config.logLevel, service: 'seed' });
  const pool = createPool(config.databaseUrl);

  try {
    const sqlFiles = await runSeedFiles(pool, config.seedsDir);
    const usersInserted = await seedDemoUsers(pool);

    log.info('seed data loaded', {
      sqlFiles,
      usersInserted,
    });
  } finally {
    await pool.end();
  }
}

await main();
