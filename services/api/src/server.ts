import { createPool } from './lib/db.js';
import { createLogger } from './lib/logger.js';
import { createApp } from './http/app.js';
import { loadConfig } from './config/env.js';

const config = loadConfig();
const logger = createLogger({ level: config.logLevel, service: 'api' });
const pool = createPool(config.databaseUrl);
const app = createApp({ pool, config, logger });

const server = app.listen(config.port, () => {
  logger.info('api listening', { port: config.port });
});

const shutdown = (signal: string): void => {
  logger.info('shutting down', { signal });
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
};

process.on('SIGINT', () => {
  shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
