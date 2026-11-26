import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Pool } from 'pg';
import { loadConfig } from '../config/env.js';
import { createPool } from '../lib/db.js';
import { createLogger } from '../lib/logger.js';
import type { Logger } from '../lib/logger.js';

/**
 * Migration runner.
 *
 * Rules:
 *  - Each .sql file runs once, inside its own transaction, in filename order.
 *  - The checksum of every applied file is stored. If a file changes after it
 *    was applied, the runner refuses to continue: history is not rewritten.
 *  - Migrations are additive. Destructive changes need a new migration.
 */

const MIGRATION_FILE_PATTERN = /^\d{4}_[a-z0-9_]+\.sql$/;

const CREATE_MIGRATIONS_TABLE = `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version    text PRIMARY KEY,
    checksum   text NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT now()
  )
`;

interface AppliedMigration {
  version: string;
  checksum: string;
}

interface MigrationFile {
  readonly version: string;
  readonly sql: string;
  readonly checksum: string;
}

export async function runMigrations(
  pool: Pool,
  migrationsDir: string,
  log: Logger,
): Promise<string[]> {
  await pool.query(CREATE_MIGRATIONS_TABLE);

  const applied = new Map(
    (
      await pool.query<AppliedMigration>(
        'SELECT version, checksum FROM schema_migrations ORDER BY version',
      )
    ).rows.map((row) => [row.version, row.checksum]),
  );

  const newlyApplied: string[] = [];

  for (const file of await loadMigrationFiles(migrationsDir)) {
    const existingChecksum = applied.get(file.version);

    if (existingChecksum !== undefined) {
      if (existingChecksum !== file.checksum) {
        throw new Error(
          `Migration ${file.version} was modified after being applied. ` +
            'Add a new migration instead of editing history.',
        );
      }
      continue;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(file.sql);
      await client.query('INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)', [
        file.version,
        file.checksum,
      ]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    log.info('migration applied', { version: file.version });
    newlyApplied.push(file.version);
  }

  if (newlyApplied.length === 0) {
    log.info('database schema is up to date');
  }

  return newlyApplied;
}

async function loadMigrationFiles(migrationsDir: string): Promise<MigrationFile[]> {
  const entries = await readdir(migrationsDir);
  const versions = entries.filter((entry) => MIGRATION_FILE_PATTERN.test(entry)).sort();

  return Promise.all(
    versions.map(async (entry) => {
      const sql = await readFile(join(migrationsDir, entry), 'utf8');
      return {
        version: entry.replace(/\.sql$/, ''),
        sql,
        checksum: createHash('sha256').update(sql).digest('hex'),
      };
    }),
  );
}

async function main(): Promise<void> {
  const config = loadConfig();
  const log = createLogger({ level: config.logLevel, service: 'migrate' });
  const pool = createPool(config.databaseUrl);

  try {
    await runMigrations(pool, config.migrationsDir, log);
  } finally {
    await pool.end();
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
