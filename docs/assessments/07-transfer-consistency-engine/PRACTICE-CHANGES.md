# Practice changes · Assessment 07

Five small changes an evaluator might request during the review. Each one touches a different part
of the write path, and none requires editing an applied migration.

---

## Exercise 1 · Add a maximum transfer amount

**Ask:** "No single transfer may exceed 100000.0000."

**Where:** `services/api/src/modules/transfers/transfers.schema.ts` — add a `.refine()` to the Zod
object that parses `amount` with the existing money regex and compares it as a decimal string;
`transfers.service.ts` is the alternative location if the limit should be role-dependent.

**Why it is interesting:** it is a policy limit, not an invariant of double-entry accounting, so it
belongs in the request/schema layer. Comparing strings (or BigInt) keeps precision; do not use
`Number(amount)`.

**Prove it:** `POST /v1/transfers` with `amount: "100000.0001"` returns `400 VALIDATION_ERROR`, while
`100000.0000` succeeds and posts two ledger lines.

---

## Exercise 2 · Include the reference in the outbox payload

**Ask:** "The notification should name the reference as well as the transaction id."

**Where:** `services/api/src/modules/transfers/transfers.service.ts`, in the `enqueueOutbox()` call —
add `reference: posted.reference` to `payload`. The template in
`services/worker/src/outbox.ts` already reads `payload.reference`, so no worker change is needed.

**Why it is interesting:** it shows that the API writes the event and the worker only formats it.
Nothing about the money movement changes.

**Prove it:** post a transfer, query
`SELECT payload FROM outbox_events WHERE event_type = 'transfer.posted' ORDER BY created_at DESC LIMIT 1;`
and confirm the new key. Run one worker cycle as in Assessment 08's `DEMO.md` and read the queued
notification body.

---

## Exercise 3 · Reject transfers to a frozen destination wallet

**Ask:** "A frozen account cannot receive money."

**Where:** `assertUsableWallet()` in `transfers.repo.ts` — accept a mode or add a second check for
the target, testing `a.status = 'active'` rather than the source-only check. Keep the check inside
the locked read so the status cannot change under the request.

**Why it is interesting:** it forces a conscious decision about _which_ wallet is being validated
and demonstrates that the check is made while holding `FOR UPDATE`.

**Prove it:** set a wallet to `frozen`, attempt a transfer into it and expect `409 CONFLICT` with no
ledger rows.

---

## Exercise 4 · Change the conflict message for a stale idempotency key

**Ask:** "Make the body-reuse error more actionable."

**Where:** `transfers.service.ts`, where `replay()` throws `AppError.conflict(...)` for a hash
mismatch. Update the message, not the code: keep `CONFLICT` / HTTP 409.

**Why it is interesting:** stable error **codes** are contracts; prose can improve without breaking
clients. The matching assertions live in `services/api/test/transfers.test.ts`.

**Prove it:** reuse a key with a different amount and confirm the new message with a `409 CONFLICT`
status and code.

---

## Exercise 5 · Make the overdraft guard cover a new wallet type

**Ask:** "The deferred guard should also check savings accounts."

**Where:** add a **new** migration `db/migrations/0007_*.sql` that creates a second deferred trigger
(e.g. on `wallet_entries_not_overdrawn_savings`) rather than editing `0005_transfer_engine.sql`.
Mirror the existing trigger function and extend its account-type predicate. Add a database test in
`ledger.schema.test.ts` or `transfers.test.ts`.

**Why it is interesting:** it reinforces the immutability rule — the migration runner in
`services/api/src/db/migrate.ts` checksums applied files and refuses to continue if one changes.

**Prove it:** run `make db-reset` (or point the tests at `fincore_test`) and confirm the new trigger
is applied and that the existing trial-balance view stays balanced.

---

## If the evaluator asks for something else

Follow the same layering as the production path: schema for input shape, service for business
decision, repo for SQL and locks, a new migration for a database invariant, and a focused test.
Run `pnpm --filter @fincore/api test` and `make check`. Never edit an applied migration or add a
second, competing idempotency mechanism in the controller.
