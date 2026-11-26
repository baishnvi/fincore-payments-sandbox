# Assessment 12 · Ledger and payment testing

**Objective (from the brief).** Build automated evidence for the money path: prove that double-entry
rules hold even for direct SQL, that transfer and payment HTTP flows behave correctly, and that
notifications are queued and retried — without relying on mocks of the database.

## What was built

A layered test suite that exercises the real Express app, the real PostgreSQL schema and the real
worker functions. Tests run against a dedicated `fincore_test` database and reset it from the
migrations before the suite starts.

| Layer                         | Implementation                                                                                                                                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Test database bootstrap       | `services/api/test/global-setup.ts`: reset schema → run migrations; `assert-test-database.ts` refuses any database whose name lacks `test`                                                     |
| Shared DB handle and helpers  | `test/db.ts` (`pool`, `truncateAll`, `expectDbError`); `test/helpers.ts` (real app via `createApp`, login/MFA, `createActor`) and `test/factories.ts`                                          |
| Ledger invariants (SQL level) | `src/modules/ledger/ledger.schema.test.ts`: balanced postings, deferred checks, append-only entries, money precision, state machine, holds, read models                                        |
| Transfer HTTP flows           | `test/transfers.test.ts`: internal posting, external withdrawal, idempotent replay, rejected requests; asserts ledger rows, balances, versions, outbox                                         |
| Integration HTTP flows        | `test/integrations.test.ts`: payments, HMAC webhooks, dedupe, notifications, settlements and reconciliation                                                                                    |
| Other domain flows            | `test/accounts.test.ts`, `beneficiaries.test.ts`, `disputes.test.ts`, `transactions.test.ts`, `risk.test.ts`, `users.test.ts`, `identity.test.ts`                                              |
| Worker tests                  | `services/worker/test/worker.test.ts`: outbox publishing, notification delivery/retry, one complete cycle; `global-setup.ts` guards the test database                                          |
| Exact calculation tests       | `services/analytics/tests/test_money.py`, `test_fees.py`, `test_interest.py`, `test_amortization.py`, `test_allocation.py`, `test_conversion.py`, `test_reconciliation.py`, `test_risk_api.py` |
| Runner configuration          | `services/api/vitest.config.ts` (no file parallelism, real DB setup), `services/worker/vitest.config.ts`, `services/analytics/pyproject.toml`                                                  |
| Developer commands            | `make test-api`, `make test-worker`, `make test-python`, `make test`, `make check`; `pnpm --filter @fincore/api test`                                                                          |

## Why these choices

- **Test the real thing.** The API tests construct the actual Express app and talk to PostgreSQL.
  Mocking `pool.query` would verify the mock, not the constraints and triggers that protect money.
- **One database, one file at a time.** `fileParallelism: false` in `vitest.config.ts`, because
  suites share tables and `truncateAll()` runs before each test. Determinism is worth more here than
  wall-clock speed.
- **A destructive guard.** `assert-test-database.ts` refuses to run if the database name does not
  contain `test`. This is the cheapest protection against wiping the development database.
- **Assertion at three levels.** A transfer test checks the HTTP result, the two ledger rows and the
  derived balance view. A payment test checks the API response, the audit row and the outbox event.
  A worker test checks the queued notification and its final status.
- **Stable SQLSTATE assertions.** `expectDbError()` checks codes such as `23514` and `check_violation`
  so a message edit cannot silently weaken a rule.
- **Exactness is tested, not assumed.** Python tests use `Decimal`; API tests assert decimal strings
  with four places; money is never compared as a floating point number.
- **Results are captured, not pasted.** This documentation pass does not include test counts;
  Test output is captured in TEST-REPORT.txt.

## Acceptance-criteria mapping

| Criterion                                                       | Evidence                                                                                                                          |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Can be run from documented setup                                | `make db-create`, `make db-migrate`, targeted commands in `DEMO.md`                                                               |
| Business behaviour enforced by the backend, not the interface   | Direct-SQL ledger tests bypass the UI entirely; HTTP tests exercise the real app                                                  |
| Automated tests pass and results are included                   | `pnpm --filter @fincore/api test`, `pnpm --filter @fincore/worker test`, `make check`; Test output is captured in TEST-REPORT.txt |
| Invalid input and failure conditions handled with useful errors | Tests assert 400/401/403/404/409 codes, SQLSTATEs and error messages in `error-handler.ts`                                        |
| Learner can explain and modify during review                    | `REVIEW-QA.md`, `PRACTICE-CHANGES.md`, `DEMO.md`                                                                                  |

## How to verify in one minute

```bash
cd /Users/pankaj/baishnviProject
export TEST_DATABASE_URL="postgres://pankaj@127.0.0.1:5432/fincore_test"
export JWT_SECRET="local_demo_jwt_secret_0123456789abcdef"
export MFA_SECRET="local_demo_mfa_secret_0123456789abcdef"
export PROVIDER_WEBHOOK_SECRET="local_demo_webhook_secret_0123456789abcdef"
make db-create
pnpm --filter @fincore/api exec vitest run src/modules/ledger/ledger.schema.test.ts
```

Expected: the ledger SQL file passes and the process exits 0. The full set of commands is in
`DEMO.md`.

## Known limitations (honest list)

- The API suite is integration-heavy; there are no unit tests that mock the transfer service. This
  is deliberate for rules enforced by SQL, but it means tests need a running PostgreSQL server.
- Tests are serial within a file/process and truncate shared tables; adding a parallel runner would
  require per-test database isolation.
- Risk-service tests rely on the analytics HTTP boundary; no live ML model or external scoring API
  is involved. The analytics rules are deterministic and rule-based.
- Frontend component tests exist under `apps/web` but are presentation-level; they are not evidence
  for ledger correctness.
- No coverage threshold or mutation-testing tool is configured. The evidence is behavioral
  assertions, not a coverage percentage.
- All test users and amounts are synthetic. Docker/Compose manifests exist under `deploy/` but
  images may not have been built locally; the documented commands use local processes. There is no
  `git` repository by request.
- `make check` includes the Python suite; it needs the virtualenv created by `make python-install`
  (part of `make install`).
