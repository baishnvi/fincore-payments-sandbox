import { pathToFileURL } from 'node:url';
import { Pool } from 'pg';
import { loadWorkerConfig } from './config.js';
import type { WorkerConfig } from './config.js';
import { createLeaderLock } from './leader.js';
import { createWorkerLogger } from './logger.js';
import type { WorkerLogger } from './logger.js';
import { deliverNotifications } from './notifications.js';
import type { DeliveryResult } from './notifications.js';
import { publishOutbox } from './outbox.js';
import type { OutboxResult } from './outbox.js';

export interface WorkerCycleResult {
  readonly outbox: OutboxResult;
  readonly notifications: DeliveryResult;
}

/** One deterministic pass. Exported for tests and for a manual trigger. */
export async function runOnce(
  pool: Pool,
  logger: WorkerLogger,
  config: WorkerConfig,
): Promise<WorkerCycleResult> {
  const outbox = await publishOutbox(pool, logger, config.batchSize, config.maxAttempts);
  const notifications = await deliverNotifications(
    pool,
    logger,
    config.batchSize,
    config.maxAttempts,
  );
  return { outbox, notifications };
}

export async function main(): Promise<void> {
  const config = loadWorkerConfig();
  const logger = createWorkerLogger(config.logLevel);
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: 5,
    application_name: 'fincore-worker',
  });
  const leader = createLeaderLock(config.redisUrl, logger);

  const state = { running: true };
  const isRunning = (): boolean => state.running;
  const stop = (): void => {
    state.running = false;
    logger.info('shutdown requested');
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  logger.info('worker started', {
    redisConfigured: config.redisUrl !== null,
    pollIntervalMs: config.pollIntervalMs,
  });

  try {
    while (isRunning()) {
      try {
        if (await leader.acquire()) {
          const result = await runOnce(pool, logger, config);
          if (
            result.outbox.published > 0 ||
            result.outbox.failed > 0 ||
            result.notifications.sent > 0
          ) {
            logger.info('worker cycle complete', result);
          }
        }
      } catch (error) {
        logger.error('worker cycle failed', {
          error: error instanceof Error ? error.message : 'unknown error',
        });
      }

      if (isRunning()) {
        await new Promise<void>((resolve) => {
          setTimeout(resolve, config.pollIntervalMs);
        });
      }
    }
  } finally {
    await leader.release();
    await leader.close();
    await pool.end();
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
    logger.info('worker stopped');
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  await main();
}
