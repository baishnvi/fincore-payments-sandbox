# Review questions · Assessment 12

Answers are written the way they should be spoken: short, concrete, pointing at a file.

**1. Which database do the tests use, and how is it protected?**
`TEST_DATABASE_URL`, normally `fincore_test`. `services/api/test/assert-test-database.ts` and the
worker's `test/global-setup.ts` refuse to continue unless the database name contains `test`, because
global setup drops the public schema. `make db-create` creates both dev and test databases.

**2. What happens before the API suite starts?**
`services/api/test/global-setup.ts` sets `NODE_ENV=test`, loads config, checks the database name,
calls `resetSchema()` and then `runMigrations()` — the same path a developer follows. A broken
migration fails before any test runs.

**3. Do the tests mock the database?**
No. `test/db.ts` creates a real `pg.Pool`, and `test/helpers.ts` builds the real Express app with
`createApp()`. Mocking `pool.query` would test the mock, not the constraints and triggers that are
the subject of the ledger assessment.

**4. How is isolation between tests achieved?**
`truncateAll()` in `test/db.ts` truncates every domain table with `RESTART IDENTITY CASCADE` before
each test, and `vitest.config.ts` sets `fileParallelism: false`. Determinism beats speed for tests
that share money tables.

**5. What do the ledger SQL tests actually prove?**
`src/modules/ledger/ledger.schema.test.ts` proves balanced postings, deferred constraint checks,
append-only entries and audit rows, rejection of more than four decimal places, zero/negative
amounts, unknown ledger accounts and currency mismatches, transaction state transitions, unique
business references, hold behaviour and clean read models (`ledger_invariant_violations` empty).
Direct SQL is used so the test bypasses the API.

**6. Why assert SQLSTATEs instead of only messages?**
`expectDbError()` in `test/db.ts` checks codes such as `23514` and then inspects the message. A
stable code identifies the class of rule even if the wording changes; the message assertion still
checks that the intended trigger fired (for example `UNBALANCED_TRANSACTION`).

**7. What does a transfer test check beyond the HTTP status?**
`test/transfers.test.ts` checks the response fields, the two `ledger_entries` rows with directions
and exact amounts, the derived balances and `accounts.version` from `account_available_balances`, the
`transfer.posted` outbox payload, the `transfers.created` audit row and the absence of invariant
violations. Idempotency tests prove that a replay returns the same reference and that a reused key
with a different body conflicts.

**8. What does the integration test prove about webhooks?**
`test/integrations.test.ts` signs the exact raw body with HMAC-SHA256, verifies status updates,
rejects missing/malformed/body-mismatched signatures with `401`, reuses an event id without adding a
second `provider_webhook_events` row, and demonstrates that terminal payment statuses are not
overwritten.

**9. What is covered in the worker suite?**
`services/worker/test/worker.test.ts` covers publishing an outbox event into a queued notification
in one transaction, skipping events with no recipient, respecting batch size, marking a successful
delivery with a local provider id, retrying a failure until the attempt limit and running a complete
cycle with `runOnce()`.

**10. Why are Python tests part of this evidence?**
Money arithmetic and risk rules live in `services/analytics` (`fincore_calc` plus FastAPI). Tests
under `services/analytics/tests/` use `Decimal`, reject JSON numbers for money, and assert exact
four-place strings, fee/interest/amortization results, reconciliation tolerance and deterministic
risk explanations. `make test-python` runs them in the local virtualenv.

**11. What about the frontend tests?**
`apps/web/components/*.test.tsx` and `apps/web/lib/*.test.ts` cover form validation, error summaries
and client-side parsing. They are presentation-level evidence and are deliberately not used to
claim ledger correctness.

**12. How do I run one focused file instead of everything?**
Use `pnpm --filter @fincore/api exec vitest run test/transfers.test.ts` (or any other path). The
`DEMO.md` gives the exact commands for the ledger, transfer, integration and worker files. For the
whole API suite use `pnpm --filter @fincore/api test`.

**13. What does `make check` do?**
`lint`, `typecheck` and `test` (Node and Python). It is the gate used before each milestone. It
requires the analytics virtualenv; `make python-install` creates it and is part of `make install`.

**14. Where are test results recorded?**
This documentation pass does not quote counts. Test output is captured in TEST-REPORT.txt. The
commands to regenerate it are in `DEMO.md`.

**15. What is not covered?**
There is no unit-level transfer test with a mocked service, no coverage threshold or mutation
testing, no concurrent stress harness in CI (the concurrency story is manual in Assessment 07), and
no real provider or email/SMS in integration tests. Redis leader election is not required for
worker correctness.

**16. How would you add a test during the review?**
Copy the shape of the nearest file: create actors with `createActor()` from `test/helpers.ts`, reset
with `beforeEach(truncateAll)`, call the real app with `supertest`, then assert both the HTTP result
and the database rows with `pool.query`. Add a new `it()` for one rule, run the focused file, then
`pnpm --filter @fincore/api test` and `make check`.

**17. Is any of the data real?**
No. Customers, emails, balances, providers and settlements are synthetic. There is no git repository
by request, and Docker/Compose manifests exist under `deploy/` but their images may not have been
built locally; the documented commands run processes and tests directly.
