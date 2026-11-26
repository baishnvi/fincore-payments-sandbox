import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import type { WorkerLogger } from './logger.js';

/**
 * Optional Redis leader election.
 *
 * Correctness does not depend on Redis: outbox and notification claims use
 * FOR UPDATE SKIP LOCKED. Redis only avoids waking every worker on every tick.
 * If Redis is unavailable the worker logs a warning and continues in
 * database-only mode, which is safe.
 */

const LOCK_KEY = 'fincore:worker:leader';
const LOCK_SECONDS = 30;

export interface LeaderLock {
  acquire(): Promise<boolean>;
  release(): Promise<void>;
  close(): Promise<void>;
}

/** Without Redis every worker may run; row locks still prevent double work. */
const DATABASE_ONLY_LOCK: LeaderLock = {
  acquire: () => Promise.resolve(true),
  release: () => Promise.resolve(),
  close: () => Promise.resolve(),
};

export function createLeaderLock(redisUrl: string | null, logger: WorkerLogger): LeaderLock {
  return redisUrl === null ? DATABASE_ONLY_LOCK : createRedisLeaderLock(redisUrl, logger);
}

interface RedisLockState {
  connected: boolean;
  held: boolean;
}

async function connectRedis(
  redis: Redis,
  logger: WorkerLogger,
  state: RedisLockState,
): Promise<boolean> {
  if (state.connected) return true;
  try {
    await redis.connect();
    state.connected = true;
    return true;
  } catch (error) {
    logger.warn('Redis unavailable; using database-only coordination', {
      error: error instanceof Error ? error.message : 'unknown error',
    });
    return false;
  }
}

function createRedisLeaderLock(redisUrl: string, logger: WorkerLogger): LeaderLock {
  const token = randomUUID();
  const redis = new Redis(redisUrl, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
  });
  const state: RedisLockState = { connected: false, held: false };

  return {
    acquire: async (): Promise<boolean> => {
      if (!(await connectRedis(redis, logger, state))) return true;
      try {
        const result = await redis.set(LOCK_KEY, token, 'EX', LOCK_SECONDS, 'NX');
        state.held = result === 'OK';
        return state.held;
      } catch (error) {
        logger.warn('Redis lock unavailable; using database-only coordination', {
          error: error instanceof Error ? error.message : 'unknown error',
        });
        return true;
      }
    },
    release: async (): Promise<void> => {
      if (!state.held || !state.connected) return;
      try {
        const current = await redis.get(LOCK_KEY);
        if (current === token) await redis.del(LOCK_KEY);
      } catch (error) {
        logger.warn('Could not release Redis lock', {
          error: error instanceof Error ? error.message : 'unknown error',
        });
      } finally {
        state.held = false;
      }
    },
    close: (): Promise<void> => {
      if (state.connected) {
        redis.disconnect();
        state.connected = false;
      }
      return Promise.resolve();
    },
  };
}
