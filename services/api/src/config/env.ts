import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * Configuration is read once at process start and validated eagerly: a service
 * that starts with a missing DATABASE_URL is worse than one that refuses to
 * start. Nothing here has a default that could silently point at the wrong
 * database or use a weak secret.
 */

export type NodeEnv = 'development' | 'test' | 'production';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface AppConfig {
  readonly env: NodeEnv;
  readonly databaseUrl: string;
  readonly logLevel: LogLevel;
  readonly migrationsDir: string;
  readonly seedsDir: string;
  readonly port: number;
  readonly jwtSecret: string;
  readonly mfaSecret: string;
  readonly analyticsBaseUrl: string;
  readonly providerWebhookSecret: string;
  readonly redisUrl: string | null;
  readonly accessTokenTtlSeconds: number;
  readonly refreshTokenTtlSeconds: number;
  readonly stepUpTtlSeconds: number;
}

const NODE_ENVS: readonly NodeEnv[] = ['development', 'test', 'production'];
const LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];
const MINIMUM_SECRET_LENGTH = 32;

/** Repository root, resolved from this file's location (services/api/src/config). */
const REPO_ROOT = resolve(import.meta.dirname, '../../../..');

export function loadConfig(env: NodeEnv = parseNodeEnv(process.env.NODE_ENV)): AppConfig {
  loadDotEnv();

  return {
    env,
    databaseUrl:
      env === 'test' ? requireVariable('TEST_DATABASE_URL') : requireVariable('DATABASE_URL'),
    logLevel: parseLogLevel(process.env.LOG_LEVEL),
    migrationsDir: process.env.MIGRATIONS_DIR ?? join(REPO_ROOT, 'db/migrations'),
    seedsDir: process.env.SEEDS_DIR ?? join(REPO_ROOT, 'db/seeds'),
    port: parsePositiveInteger('PORT', 4100),
    jwtSecret: requireSecret('JWT_SECRET'),
    mfaSecret: requireSecret('MFA_SECRET'),
    analyticsBaseUrl: process.env.ANALYTICS_BASE_URL ?? 'http://127.0.0.1:8100',
    providerWebhookSecret: requireSecret('PROVIDER_WEBHOOK_SECRET'),
    redisUrl: process.env.REDIS_URL ?? null,
    accessTokenTtlSeconds: parsePositiveInteger('ACCESS_TOKEN_TTL_SECONDS', 900),
    refreshTokenTtlSeconds: parsePositiveInteger('REFRESH_TOKEN_TTL_SECONDS', 2_592_000),
    stepUpTtlSeconds: parsePositiveInteger('STEP_UP_TTL_SECONDS', 600),
  };
}

function parseNodeEnv(raw: string | undefined): NodeEnv {
  if (raw === undefined || raw === '') return 'development';
  if (NODE_ENVS.includes(raw as NodeEnv)) return raw as NodeEnv;
  throw new Error(`NODE_ENV must be one of ${NODE_ENVS.join(', ')}; received "${raw}"`);
}

function parseLogLevel(raw: string | undefined): LogLevel {
  if (raw === undefined || raw === '') return 'info';
  if (LOG_LEVELS.includes(raw as LogLevel)) return raw as LogLevel;
  throw new Error(`LOG_LEVEL must be one of ${LOG_LEVELS.join(', ')}; received "${raw}"`);
}

function requireVariable(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') {
    throw new Error(`${name} is required. Copy .env.example to .env and fill it in.`);
  }
  return value;
}

function requireSecret(name: string): string {
  const value = requireVariable(name);
  if (value.startsWith('CHANGE_ME') || value.length < MINIMUM_SECRET_LENGTH) {
    throw new Error(
      `${name} must be at least ${String(MINIMUM_SECRET_LENGTH)} characters and not a placeholder. ` +
        'Generate one with: openssl rand -hex 32',
    );
  }
  return value;
}

function parsePositiveInteger(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;

  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer; received "${raw}"`);
  }
  return value;
}

/**
 * Minimal .env loader: the repository keeps one file at the root, and the
 * caller's real environment always wins over the file.
 */
function loadDotEnv(): void {
  const path = findEnvFile(import.meta.dirname);
  if (path === null) return;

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
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function findEnvFile(startDir: string): string | null {
  let directory = startDir;
  for (let depth = 0; depth < 5; depth += 1) {
    const candidate = join(directory, '.env');
    if (existsSync(candidate)) return candidate;

    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  return null;
}
