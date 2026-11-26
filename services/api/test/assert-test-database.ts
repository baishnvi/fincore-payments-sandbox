/**
 * Guard rail for destructive test setup.
 *
 * The test suite drops the public schema. Refusing to run unless the database
 * name clearly marks it as a test database is the cheapest possible protection
 * against wiping a development database by mistake.
 */
export function assertTestDatabase(databaseUrl: string): void {
  const databaseName = databaseUrl.split('/').pop()?.split('?')[0] ?? '';

  if (!databaseName.includes('test')) {
    throw new Error(
      `Refusing to run tests against "${databaseName}": the database name must contain "test".`,
    );
  }
}
