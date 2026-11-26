# Assessment 07 · Transfer consistency engine

**Objective (from the brief).** Make money movement atomic and repeat-safe: concurrent transfers must
not overdraw a wallet, retried requests must not post twice, balances and ledger rows must agree,
and side effects such as notifications must not describe work that rolled back.

## What was built

A single `POST /transfers` write path in which the idempotency claim, balance check, posting,
version bump, outbox event and audit row all happen in one PostgreSQL transaction.

| Area                 | Implementation                                                                                                                          |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP entry           | `modules/transfers/transfers.routes.ts`: `POST /transfers`, `transfers:create`, Zod body validation                                     |
| Request schema       | `modules/transfers/transfers.schema.ts`: UUIDs, decimal-string amount ≤ 4 places, 3-letter currency, idempotency key 8–120 chars        |
| Idempotency          | `idempotency_keys` in `db/migrations/0005_transfer_engine.sql`; `claimIdempotency` / `completeIdempotency` in `transfers.repo.ts`       |
| Request hash         | `hashRequest()` in `transfers.service.ts` stores `sha256:<hex>` of the canonical body; a reused key with a different body is `CONFLICT` |
| Concurrency control  | `lockWallet()` uses `SELECT ... FOR UPDATE OF a` in `transfers.repo.ts`                                                                 |
| Available balance    | `account_available_balances` view in migration `0005` = ledger balance minus active, unexpired holds                                    |
| Posting              | `postTransfer()` inserts one `transactions` row plus a balanced debit/credit pair in `ledger_entries`                                   |
| Optimistic marker    | `bumpVersions()` increments `accounts.version` for the wallets touched; the API result reports the new source version                   |
| Transactional outbox | `enqueueOutbox()` in `lib/outbox.ts` inserts `transfer.posted` using the same `PoolClient` as the money movement                        |
| Audit                | `recordAudit()` writes `transfers.created` with the same request id returned to the caller                                              |
| Database guard       | Deferred constraint trigger `wallet_entries_not_overdrawn()` in migration `0005`; rejects a negative wallet at `COMMIT`                 |
| Internal vs external | `toAccountId` posts a `transfer` to another wallet; `beneficiaryId` posts a `withdrawal` to `CASH.SETTLEMENT`                           |
| Money precision      | `parseMoneyInput()` → BigInt in `lib/money-db.ts` / `packages/shared/src/money.ts`; DB column is `NUMERIC` with scale 4                 |

## Why these choices

- **One transaction is the consistency boundary.** If any step fails, the posting, version bump,
  outbox row, audit row and idempotency completion all roll back together. There is no window in
  which a notification can describe a transfer that does not exist.
- **Row locks serialise the wallets.** `FOR UPDATE OF a` is taken before the available balance is
  read from the view, so two simultaneous debits of the same wallet cannot both pass the check.
  Lock order follows the service flow: source first, then target.
- **The view, not a cached number, decides spendability.** `account_available_balances` derives the
  ledger balance and subtracts active holds, so a hold reduces spending power without pretending
  money has moved.
- **Idempotency is claimed atomically.** The primary key is `(scope, user_id, key)`; an
  `INSERT ... ON CONFLICT DO NOTHING` decides ownership. A retry returns the stored response; the
  request hash detects a caller reusing the key for a different body instead of silently returning
  the wrong result.
- **The database checks the invariant again at commit.** The deferred overdraft trigger is
  deliberately deferrable: a correct posting is written as two statements, and the wallet balance
  is validated once after both exist.
- **Versions expose concurrency.** `accounts.version` is not a cache and not a substitute for row
  locks; it gives clients an observable marker that a wallet changed.
- **External money has a ledger destination.** A beneficiary payout credits the system
  `CASH.SETTLEMENT` account, so the books remain double-entry even though no customer wallet is the
  target. Only the beneficiary's last four digits are ever stored.

## Acceptance-criteria mapping

| Criterion                                                       | Evidence                                                                                                    |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Can be run from documented setup                                | `make demo` plus the local API process in `DEMO.md`                                                         |
| Business behaviour enforced by the backend, not the interface   | Rules in `transfers.service.ts`, `transfers.repo.ts` and migration `0005`; no UI is involved in a posting   |
| Automated tests pass and results are included                   | `pnpm --filter @fincore/api test`, `make check`; Test output is captured in TEST-REPORT.txt                 |
| Invalid input and failure conditions handled with useful errors | `VALIDATION_ERROR`, `CONFLICT` (insufficient balance, key reuse, inactive wallet), `NOT_FOUND`, `FORBIDDEN` |
| Learner can explain and modify during review                    | `REVIEW-QA.md`, `PRACTICE-CHANGES.md`, `DEMO.md`                                                            |

## How to verify in one minute

```bash
cd /Users/pankaj/baishnviProject
make demo
# start the API as shown in DEMO.md, then log in as customer@fincore.test
curl -s -X POST http://127.0.0.1:4100/v1/transfers \
  -H "authorization: Bearer $ACCESS" -H 'content-type: application/json' \
  -d '{"fromAccountId":"30000000-0000-4000-8000-000000000001","toAccountId":"30000000-0000-4000-8000-000000000002","amount":"10.0000","currency":"INR","idempotencyKey":"quick-check-0001"}' \
  | jq '{reference: .data.reference, status: .data.status}'
psql "$DATABASE_URL" -c "SELECT count(*) AS violations FROM ledger_invariant_violations;"
```

Expected: `status` is `"posted"` and the invariant query returns `0`. Re-run the same curl and the
response contains the same `reference`.

## Known limitations (honest list)

- There is no isolated unit test that mocks the service; automated evidence comes from HTTP/database
  integration tests in `services/api/test/transfers.test.ts`, the ledger SQL tests in
  `ledger.schema.test.ts` and the worker outbox tests. The idempotency replay and concurrency story
  is also demonstrated manually in `DEMO.md`.
- Redis is not required. It is used only for optional worker leader election; correctness comes
  from PostgreSQL row locks and `FOR UPDATE SKIP LOCKED` (Assessment 08).
- Holds are not created by the transfer API. The view and the database guard honour them, but a
  separate hold workflow would need to be added.
- There is no fee, FX or multi-currency transfer: source, target and amount must share a currency.
  External payouts are recorded as ledger withdrawals, not real bank instructions.
- The deferred guard checks the ledger balance, not the hold-adjusted balance; the application's
  pre-check against the view is what enforces holds. A future database rule could close that gap.
- All data is synthetic. Docker/Compose manifests exist under `deploy/` but images may not have been
  built locally; the demo uses local processes. There is no `git` repository by request.
