# Files added by Assessment 03

Everything below was created for this assessment. No files outside this list were changed.

## Database

| File                                   | Purpose                                                       |
| -------------------------------------- | ------------------------------------------------------------- |
| `db/migrations/0001_core_schema.sql`   | Domains, enums and the six core tables with their constraints |
| `db/migrations/0002_ledger_guards.sql` | Immutability, balance invariant, state machine, read models   |
| `db/seeds/dev_seed.sql`                | Idempotent synthetic demo data (two customers, two wallets)   |

## Application

| File                                              | Purpose                                                            |
| ------------------------------------------------- | ------------------------------------------------------------------ |
| `services/api/src/db/migrate.ts`                  | Checksummed migration runner, refuses edited history               |
| `services/api/src/db/seed.ts`                     | Seed CLI                                                           |
| `services/api/src/db/seed-data.ts`                | Schema reset and seed-file execution                               |
| `services/api/src/db/reset.ts`                    | `db:reset` CLI                                                     |
| `services/api/src/lib/db.ts`                      | Typed query helper and transaction wrapper                         |
| `services/api/src/lib/logger.ts`                  | Structured JSON logging                                            |
| `services/api/src/config/env.ts`                  | Eager configuration validation and `.env` loading                  |
| `services/api/src/modules/ledger/ledger.types.ts` | Read-model types (NUMERIC/BIGINT stay strings)                     |
| `services/api/src/modules/ledger/ledger.repo.ts`  | Balance, wallet balance, entries, trial balance, invariant queries |

## Tests

| File                                                    | Purpose                                                 |
| ------------------------------------------------------- | ------------------------------------------------------- |
| `services/api/src/modules/ledger/ledger.schema.test.ts` | 22 tests proving each database rule                     |
| `services/api/test/global-setup.ts`                     | Rebuilds the test database from migrations              |
| `services/api/test/db.ts`                               | Pool, truncation, SQLSTATE assertion helper             |
| `services/api/test/factories.ts`                        | Row builders used by tests                              |
| `services/api/test/assert-test-database.ts`             | Refuses to run destructive tests on a non-test database |
| `packages/shared/src/money.ts`                          | Exact money type and arithmetic                         |
| `packages/shared/src/money.test.ts`                     | 13 tests for parsing, precision and arithmetic          |

## Project scaffolding (shared by every assessment)

`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc`,
`.prettierignore`, `.env.example`, `Makefile`, `README.md`, `docs/`.
