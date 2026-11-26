import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export type WorkerLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface WorkerConfig {
  readonly databaseUrl: string;
  readonly redisUrl: string | null;
  readonly pollIntervalMs: number;
  readonly batchSize: number;
  readonly maxAttempts: number;
  readonly logLevel: WorkerLogLevel;
}

const LOG_LEVELS: readonly WorkerLogLevel[] = ['debug', 'info', 'warn', 'error'];
const REPO_ROOT = resolve(import.meta.dirname, '../../..');

/** Runtime configuration. Passing `env` explicitly keeps tests hermetic. */
export function loadWorkerConfig(env: NodeJS.ProcessEnv = loadDotEnv(process.env)): WorkerConfig {
  const databaseUrl =
    env.NODE_ENV === 'test' ? env.TEST_DATABASE_URL : (env.DATABASE_URL ?? env.TEST_DATABASE_URL);
  if (databaseUrl === undefined || databaseUrl.trim() === '') {
    throw new Error('DATABASE_URL is required for the worker');
  }

  return {
    databaseUrl,
    redisUrl: blankToNull(env.REDIS_URL),
    pollIntervalMs: positiveInteger(env.WORKER_POLL_MS, 1000),
    batchSize: positiveInteger(env.WORKER_BATCH_SIZE, 20),
    maxAttempts: positiveInteger(env.WORKER_MAX_ATTEMPTS, 5),
    logLevel: parseLogLevel(env.LOG_LEVEL),
  };
}

function blankToNull(value: string | undefined): string | null {
  return value === undefined || value.trim() === '' ? null : value;
}

function parseLogLevel(raw: string | undefined): WorkerLogLevel {
  if (raw === undefined || raw === '') return 'info';
  if (!LOG_LEVELS.includes(raw as WorkerLogLevel)) {
    throw new Error(`LOG_LEVEL must be one of ${LOG_LEVELS.join(', ')}`);
  }
  return raw as WorkerLogLevel;
}

function positiveInteger(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Expected a positive integer, received "${raw}"`);
  }
  return value;
}

function loadDotEnv(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const merged = { ...base };
  let directory: string = import.meta.dirname;
  let path: string | null = null;
  for (let depth = 0; depth < 4; depth += 1) {
    const candidate = join(directory, '.env');
    if (existsSync(candidate)) {
      path = candidate;
      break;
    }
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  if (path === null) return merged;

  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const separator = trimmed.indexOf('=');
    if (separator <= 0) continue;
    const key = trimmed.slice(0, separator).trim();
    const value = trimmed
      .slice(separator + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    if (merged[key] === undefined) merged[key] = value;
  }
  return merged;
}

export { REPO_ROOT };
