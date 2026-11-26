# Demo script · Assessment 12

Total time: about five minutes (the full `make check` takes longer). Every command below is
copy-pasteable. Tests never touch the development database.

```bash
cd /Users/pankaj/baishnviProject
export TEST_DATABASE_URL="postgres://pankaj@127.0.0.1:5432/fincore_test"
export JWT_SECRET="local_demo_jwt_secret_0123456789abcdef"
export MFA_SECRET="local_demo_mfa_secret_0123456789abcdef"
export PROVIDER_WEBHOOK_SECRET="local_demo_webhook_secret_0123456789abcdef"
make db-create
```

The `.env.example` file already lists these variable names. Exporting them here keeps the demo
self-contained; do not edit `.env`.

## 1. The safety guard refuses a development database

```bash
TEST_DATABASE_URL="postgres://pankaj@127.0.0.1:5432/fincore_dev" \
  pnpm --filter @fincore/api exec vitest run src/modules/ledger/ledger.schema.test.ts 2>&1 \
  | grep -m1 'database name must contain'
```

Expected: the guard in `services/api/test/assert-test-database.ts` prints
`the database name must contain "test"`. The suite stops **before** any `TRUNCATE`. Say: "The test
suite drops the public schema, so the name check is deliberate."

## 2. Ledger invariants at the SQL level

```bash
pnpm --filter @fincore/api exec vitest run src/modules/ledger/ledger.schema.test.ts
```

Expected: the file passes and the command exits 0. It proves, among other things, that an
unbalanced posting is rejected with SQLSTATE `23514`, that the balance check is deferred until
`COMMIT`, that `ledger_entries` and `audit_log` cannot be updated or deleted, that more than four
decimal places are rejected, that a transaction cannot jump `pending → settled`, and that a hold
reduces available balance without creating ledger entries.

## 3. Transfer flows through the real HTTP app

```bash
pnpm --filter @fincore/api exec vitest run test/transfers.test.ts
```

Expected: exit 0. Point at `test/transfers.test.ts` and name the four groups: internal posting,
external withdrawal, idempotency and rejected requests. The tests assert the HTTP result, the exact
debit/credit pair, balances and versions from `account_available_balances`, the outbox payload and
the `transfers.created` audit row.

## 4. Payment and webhook flows

```bash
pnpm --filter @fincore/api exec vitest run test/integrations.test.ts
```

Expected: exit 0. The suite signs the _exact_ body with HMAC, reuses an event id without creating a
second webhook row, refuses a mismatched signature with `401`, checks that terminal payment statuses
are not overwritten, and verifies reconciliation counts against a seeded transaction reference.

## 5. Worker outbox and delivery

```bash
pnpm --filter @fincore/worker test
```

Expected: exit 0. `services/worker/test/worker.test.ts` covers event → notification in one
transaction, batch limits, delivery with a local provider id, retry until the attempt limit, and a
complete cycle via `runOnce()`.

## 6. The whole API/database suite

```bash
pnpm --filter @fincore/api test
```

Expected: exit 0 with no failing files. `services/api/vitest.config.ts` runs files serially,
rebuilds the schema in global setup and truncates shared tables between tests.

## 7. The Python calculation suite

```bash
make test-python
```

Expected: exit 0. If the virtualenv is missing, the target creates it via `make python-install`.
These tests cover Decimal money, fees, interest, amortization, allocation, conversion,
reconciliation tolerance and deterministic risk scoring.

## 8. The full gate

```bash
make check
```

Expected: lint, typecheck and every suite complete successfully and the command exits 0.

## 9. Where to look when a test fails

```bash
grep -R "INSUFFICIENT_FUNDS\|UNBALANCED_TRANSACTION\|IMMUTABLE_TABLE" db/migrations | head -20
grep -R "describe(" services/api/test services/api/src/modules/ledger services/worker/test | head -20
```

Expected: the first command shows the database rules behind the failures; the second shows where
each behavioral group lives. Use `expectDbError()` from `test/db.ts` when asserting a SQLSTATE.

## 10. One-sentence summary to close

"We test the money path at three levels — raw SQL invariants, HTTP flows through the real app, and
worker side effects — against a guarded `fincore_test` database, with exact decimal assertions and
no mocked ledger."
