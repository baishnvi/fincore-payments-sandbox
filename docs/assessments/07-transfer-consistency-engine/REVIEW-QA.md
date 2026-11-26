# Review questions · Assessment 07

Answers are written the way they should be spoken: short, concrete, pointing at a file.

**1. What does the idempotency key protect against?**
A client retry after a timeout posting money twice. The key is scoped to `(scope, user_id, key)` by
the primary key in `db/migrations/0005_transfer_engine.sql`; `claimIdempotency()` in
`transfers.repo.ts` claims it with `INSERT ... ON CONFLICT DO NOTHING` inside the same transaction
as the posting.

**2. What is the request hash for?**
`hashRequest()` in `transfers.service.ts` hashes the canonical body with SHA-256. If a caller reuses
a key with different fields, `replay()` throws `CONFLICT` instead of returning a result for a
different request. The hash is stored as `sha256:<64 hex chars>`, which the DB column checks.

**3. What does a retry return?**
The stored `TransferResult` JSON from `idempotency_keys.response` once `status = 'completed'`.
`completeIdempotency()` writes it in the same transaction, so a response is only replayable if the
money movement committed. An in-progress or failed key produces `CONFLICT`.

**4. Why row locks, and where exactly?**
`lockWallet()` in `transfers.repo.ts` runs `SELECT ... FROM accounts a JOIN account_available_balances b ... FOR UPDATE OF a`. The lock on the `accounts` row serialises debits of the same wallet;
the view supplies the balance after that lock is held. The source is locked before the target, which
keeps the order predictable.

**5. Where does available balance come from?**
The `account_available_balances` view in migration `0005`: `(credits - debits) - SUM(active,
unexpired holds)`, cast to `numeric(20,4)`. Both `accounts.repo.ts` and the transfer service read
this view. Holds therefore reduce spending power without creating ledger entries.

**6. What is written in the transfer transaction?**
In `transfers.service.ts`: claim the key, lock and validate wallets, resolve target, create the
`transactions` row, insert the debit/credit pair, bump `accounts.version`, insert the
`transfer.posted` outbox event, write the `transfers.created` audit row, mark the key completed.
One `withTransaction()` in `lib/db.ts` wraps all of it.

**7. Why is the outbox insert in the same transaction?**
`enqueueOutbox()` in `lib/outbox.ts` inserts using the caller's `PoolClient`, not a separate pool.
If the posting rolls back, the event rolls back too, so the worker can never queue a notification
for a transfer that does not exist.

**8. Why bump `accounts.version`?**
It is an observable optimistic-concurrency marker. The API returns `source.version + 1` as
`data.version`, and clients can detect that a balance they saw is stale. It does **not** replace the
`FOR UPDATE` lock, which is what actually serialises the decision.

**9. What stops a negative wallet balance if someone bypasses the API?**
The deferred constraint trigger `wallet_entries_not_overdrawn()` in `0005_transfer_engine.sql`. It
is `DEFERRABLE INITIALLY DEFERRED`, so a two-line posting can be written as separate statements and
validated at `COMMIT`. It raises `INSUFFICIENT_FUNDS` with SQLSTATE `check_violation`, and only for
accounts backed by an active customer wallet.

**10. How do internal and external transfers differ?**
`resolveTarget()` in `transfers.service.ts` requires exactly one of `toAccountId` or
`beneficiaryId`. Internal targets lock the destination wallet and post kind `transfer`; external
targets look up a beneficiary scoped to the customer and credit the system `CASH.SETTLEMENT`
ledger account, posting kind `withdrawal`. Neither path stores a full account number.

**11. What error does an overdraft attempt produce?**
`assertUsableWallet()` compares BigInt amounts from the view and throws
`AppError.conflict('Insufficient available balance')` → HTTP `409 CONFLICT`. The body is parsed by
`parseMoneyInput()` first, so zero, negative and over-precise amounts fail as `VALIDATION_ERROR`
before any lock is taken.

**12. How is currency handled?**
It must be a three-letter uppercase code; source, destination and amount must all match.
`compareMoney()` in `packages/shared/src/money.ts` refuses to compare different currencies, and the
ledger's composite keys stop currency drift in the database.

**13. What does the worker do with the event?**
`services/worker/src/outbox.ts` claims pending events with `FOR UPDATE SKIP LOCKED`, turns
`transfer.posted` into a queued notification in the same transaction, and marks the event published.
Delivery is a local adapter in `services/worker/src/notifications.ts`. See Assessment 08.

**14. How would you change the transfer rules safely?**
Input limits go in `transfers.schema.ts`; business checks go in `transfers.service.ts`; SQL and
locking changes go in `transfers.repo.ts`; database invariants get a **new numbered migration**
(`0007_*.sql`), never an edit to `0005`. Add a focused test and run
`pnpm --filter @fincore/api test` and `make check`.

**15. How is this assessment verified?**
`DEMO.md` walks through posting, replay, key reuse, balances, the outbox row, an API-level overdraft
and a raw-SQL overdraft. Automated commands are `pnpm --filter @fincore/api test` and `make check`;
Test output is captured in TEST-REPORT.txt.

**16. What is still missing?**
A dedicated transfer service test file, hold creation APIs, fees/FX, real payout rails, and a
distributed lock across services besides the optional Redis leader election in the worker. All data
is synthetic; there is no git repository by request, and Docker images may not have been built
locally.
