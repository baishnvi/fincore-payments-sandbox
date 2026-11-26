import type { Pool } from 'pg';
import { hashPassword } from '../modules/identity/password.js';
import { createUser } from '../modules/identity/users.repo.js';
import type { UserRole } from '../modules/identity/identity.types.js';

/**
 * Synthetic staff and customer accounts for local development and demos.
 *
 * Passwords are hashed with scrypt before they reach the database. The plaintext
 * is published here on purpose: these accounts exist only in local and test
 * databases and never touch a real system.
 */

const DEMO_PASSWORD = 'DemoPass!234';

const DEMO_USERS: readonly { email: string; role: UserRole; customerEmail?: string }[] = [
  { email: 'customer@fincore.test', role: 'customer', customerEmail: 'aarav.sharma@example.test' },
  { email: 'support@fincore.test', role: 'support_agent' },
  { email: 'ops@fincore.test', role: 'operations_analyst' },
  { email: 'finance@fincore.test', role: 'finance_admin' },
  { email: 'admin@fincore.test', role: 'platform_admin' },
];

export async function seedDemoUsers(pool: Pool): Promise<number> {
  let inserted = 0;

  for (const entry of DEMO_USERS) {
    const existing = await pool.query('SELECT 1 FROM users WHERE lower(email) = lower($1)', [
      entry.email,
    ]);
    if (existing.rowCount !== null && existing.rowCount > 0) continue;

    let customerId: string | null = null;
    if (entry.role === 'customer') {
      const customer = await pool.query<{ id: string }>(
        'SELECT id FROM customers WHERE lower(email) = lower($1)',
        [entry.customerEmail ?? entry.email],
      );
      customerId = customer.rows[0]?.id ?? null;
    }

    // One salt per user, even though the demo password is shared. Seeding is a
    // teaching example, so it should model the correct hashing pattern.
    const passwordHash = await hashPassword(DEMO_PASSWORD);
    await createUser(pool, {
      email: entry.email,
      passwordHash,
      role: entry.role,
      customerId,
    });
    inserted += 1;
  }

  return inserted;
}
