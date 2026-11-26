# Practice changes · Assessment 12

These exercises add or adjust **tests only**. Each takes a few minutes, names the file to open and
ends with the command that proves it. None edits application source or an applied migration.

---

## Exercise 1 · Test a transfer into a frozen wallet

**Ask:** "Add a test that a frozen destination wallet cannot receive money."

**Where:** add an `it()` to `describe('transfers · rejected requests')` in
`services/api/test/transfers.test.ts`. Use `createActor('customer')` + `createFundedWallet()` +
`createEmptyWallet()` from `test/helpers.ts`, then
`pool.query("UPDATE accounts SET status = 'frozen' WHERE id = $1", [destinationId])`. Assert `409
CONFLICT` and that `ledger_entries` has no new rows.

**Why it is interesting:** it tests a business rule through the real HTTP path and checks the
database side effect, not just the status code.

**Prove it:** `pnpm --filter @fincore/api exec vitest run test/transfers.test.ts`.

---

## Exercise 2 · Test that a malformed webhook signature writes no row

**Ask:** "Prove that an invalid HMAC leaves no webhook event behind."

**Where:** extend the signature test group in `services/api/test/integrations.test.ts`: count rows in
`provider_webhook_events` for a fresh event id, post with a deliberately wrong signature, assert
`401`, then count again. Reuse `createActor('finance_admin')` and the existing payment fixture.

**Why it is interesting:** it verifies the _absence_ of a side effect — the strongest statement you
can make about authentication before business logic.

**Prove it:** `pnpm --filter @fincore/api exec vitest run test/integrations.test.ts`.

---

## Exercise 3 · Add a ledger SQL test for a new precision rule

**Ask:** "Prove that five decimal places are rejected at the database level."

**Where:** add an `it()` to `describe('money precision and validity')` in
`src/modules/ledger/ledger.schema.test.ts`, using `createLedgerAccount`, `createTransaction` and
`insertEntries` from `test/factories.ts` with amount `1.00001`, then
`expectDbError(posting, '23514')`.

**Why it is interesting:** it repeats the pattern that makes Assessment 03 credible — direct SQL, a
specific SQLSTATE, no API involved. Check that no entry row survives.

**Prove it:** `pnpm --filter @fincore/api exec vitest run src/modules/ledger/ledger.schema.test.ts`.

---

## Exercise 4 · Tighten the worker retry assertion

**Ask:** "Assert that a failing notification stops at the configured attempt limit."

**Where:** in `services/worker/test/worker.test.ts`, extend the existing retry test to assert the
final `status` and `attempts` from `notifications` after repeated `deliverNotifications()` calls.
The config value comes from `loadWorkerConfig({ NODE_ENV: 'test', ... })`; no production change is
needed.

**Why it is interesting:** it distinguishes "retried" from "retried the right number of times", and
it uses the real database row rather than a spy.

**Prove it:** `pnpm --filter @fincore/worker test`.

---

## Exercise 5 · Add a Python test for an exact money boundary

**Ask:** "Prove that a JSON number is rejected for a money field."

**Where:** add a `test_*` function to `services/analytics/tests/test_calculations_api.py` using the
existing `TestClient`. Post a money value as a JSON number (for example `10.0`) to
`/calculations/fee` and assert the validation error code from `services/analytics/src/fincore_analytics/errors.py`.

**Why it is interesting:** it guards the HTTP type contract: money crosses the boundary only as a
string, so a numeric literal must fail before any `Decimal` arithmetic.

**Prove it:** `make test-python`, then `make check`.

---

## If the evaluator asks for something else

Follow the existing test shape: one rule per `it()`/`test_*`, real dependencies, an explicit
assertion on both response and stored state, and `beforeEach(truncateAll)` for API tests. Keep the
test database name containing `test` so the safety guard stays active. Run the focused file first,
then `pnpm --filter @fincore/api test`, `pnpm --filter @fincore/worker test` and `make check`.
