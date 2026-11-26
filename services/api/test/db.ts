import type { Pool } from 'pg';
import { loadConfig } from '../src/config/env.js';
import { createPool } from '../src/lib/db.js';
import { assertTestDatabase } from './assert-test-database.js';

/**
 * Shared test database handle.
 *
 * Tests talk to a real PostgreSQL instance: constraints, triggers and
 * transaction behaviour are the subject of Assessment 03, and mocking them
 * would test the mock instead of the database.
 */

const config = loadConfig('test');
assertTestDatabase(config.databaseUrl);

export const pool: Pool = createPool(config.databaseUrl);

export async function truncateAll(): Promise<void> {
  await pool.query(
    `TRUNCATE audit_log, notifications, provider_webhook_events, settlement_matches,
              reconciliation_runs, provider_payments, settlements, risk_assessments,
              outbox_events, idempotency_keys, dispute_messages, disputes, beneficiaries,
              holds, ledger_entries, transactions, sessions, mfa_challenges, users,
              accounts, ledger_accounts, customers
     RESTART IDENTITY CASCADE`,
  );
}

export async function closePool(): Promise<void> {
  await pool.end();
}

interface DatabaseError extends Error {
  readonly code?: string;
}

/**
 * Asserts that an operation fails with a specific PostgreSQL SQLSTATE, and
 * returns the error so the caller can assert on its message as well.
 */
export async function expectDbError(operation: Promise<unknown>, sqlState: string): Promise<Error> {
  try {
    await operation;
  } catch (error) {
    const databaseError = error as DatabaseError;
    if (databaseError.code !== sqlState) {
      throw new Error(
        `Expected SQLSTATE ${sqlState} but received ${databaseError.code ?? 'none'}: ${databaseError.message}`,
      );
    }
    return databaseError;
  }

  throw new Error(`Expected SQLSTATE ${sqlState}, but the operation succeeded`);
}
