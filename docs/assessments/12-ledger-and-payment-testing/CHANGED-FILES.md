# Files owned by Assessment 12

This evidence pass added only the five files in this folder. The implementation files below are the
test estate in the repository; they are listed to show the assessment scope. No application source,
test, `.env`, root `README.md`, `Makefile` or shared assessment index was changed by this
documentation pass.

## Test infrastructure

| File                                        | Purpose                                                        |
| ------------------------------------------- | -------------------------------------------------------------- |
| `services/api/test/global-setup.ts`         | Reset and re-migrate the test DB once before the API suite     |
| `services/api/test/assert-test-database.ts` | Refuse to run against a database whose name lacks `test`       |
| `services/api/test/db.ts`                   | Shared pool, `truncateAll()`, `expectDbError()`                |
| `services/api/test/helpers.ts`              | Real Express app, role actors, login/MFA, auth headers         |
| `services/api/test/factories.ts`            | Customers, wallets, ledger accounts, transactions, entries     |
| `services/api/vitest.config.ts`             | Serial files, global setup, `NODE_ENV=test`, include patterns  |
| `services/worker/test/global-setup.ts`      | Worker test database guard and migrations                      |
| `services/worker/vitest.config.ts`          | Worker suite configuration                                     |
| `services/analytics/pyproject.toml`         | pytest configuration (`testpaths`, `pythonpath`, quiet output) |

## Ledger, transfer and payment tests

| File                                                    | Purpose                                                             |
| ------------------------------------------------------- | ------------------------------------------------------------------- |
| `services/api/src/modules/ledger/ledger.schema.test.ts` | Database-level double-entry, immutability, precision, state machine |
| `services/api/test/transfers.test.ts`                   | HTTP transfers with ledger/balance/outbox/audit assertions          |
| `services/api/test/integrations.test.ts`                | Payments, signed webhooks, dedupe, notifications, settlements       |
| `services/api/test/accounts.test.ts`                    | Account reads, customer scoping, available balance                  |
| `services/api/test/beneficiaries.test.ts`               | Beneficiary creation and masking                                    |
| `services/api/test/disputes.test.ts`                    | Dispute lifecycle and conversation                                  |
| `services/api/test/transactions.test.ts`                | Transaction reads, statement, step-up confirmation                  |
| `services/api/test/risk.test.ts`                        | Risk proxy, persistence and scoped read                             |
| `services/api/test/users.test.ts`                       | Platform-admin user administration                                  |
| `services/api/src/modules/identity/identity.test.ts`    | Login, lockout, MFA, refresh, step-up                               |
| `services/api/src/modules/identity/password.test.ts`    | Password hashing                                                    |
| `services/worker/test/worker.test.ts`                   | Outbox publish, notification delivery/retry, one-cycle integration  |

## Calculation and presentation tests

| File group                                                 | Purpose                                      |
| ---------------------------------------------------------- | -------------------------------------------- |
| `services/analytics/tests/test_money.py`                   | Decimal parsing and four-place formatting    |
| `services/analytics/tests/test_fees.py`                    | Fee rules                                    |
| `services/analytics/tests/test_interest.py`                | Simple and compound interest                 |
| `services/analytics/tests/test_amortization.py`            | Schedules                                    |
| `services/analytics/tests/test_allocation.py`              | Allocation exactness                         |
| `services/analytics/tests/test_conversion.py`              | Conversion                                   |
| `services/analytics/tests/test_reconciliation.py`          | Totals, tolerance, invalid input             |
| `services/analytics/tests/test_risk_api.py`                | Deterministic scoring, explanations, batches |
| `apps/web/components/*.test.tsx`, `apps/web/lib/*.test.ts` | Component and client parser tests            |

## Commands

| Command                              | Purpose                       |
| ------------------------------------ | ----------------------------- |
| `pnpm --filter @fincore/api test`    | API/database suite            |
| `pnpm --filter @fincore/worker test` | Worker suite                  |
| `make test-python`                   | Analytics suite               |
| `make check`                         | Lint, typecheck and all tests |
