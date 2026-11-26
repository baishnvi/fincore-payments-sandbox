# Practice changes · Assessment 08

Five small, evaluator-requestable changes. Each one has a single owner layer; none edits an applied
migration.

---

## Exercise 1 · Add a `payment.captured` notification template

**Ask:** "Notify the actor when a provider payment is captured."

**Where:** add a TEMPLATES entry in `services/worker/src/outbox.ts` keyed `payment.captured`, and add
`eventType: 'payment.captured'` to the `enqueueOutbox()` call for the capture path in
`services/api/src/modules/integrations/integrations.service.ts` (`applyWebhookStatus()` is the
natural place, using the same `PoolClient`).

**Why it is interesting:** it demonstrates that the API emits facts and the worker owns message
wording. No notification code changes.

**Prove it:** sign a webhook that sets a payment to `captured`, run one worker cycle as in `DEMO.md`,
and read `GET /integrations/notifications` with a staff token.

---

## Exercise 2 · Require a prefix on webhook event ids

**Ask:** "Provider event ids must start with `evt_`."

**Where:** `services/api/src/modules/integrations/integrations.schema.ts` — change `eventId` to
`.regex(/^evt_[A-Za-z0-9_-]{3,116}$/)`. No service or database change; update the `DEMO.md` body if
you re-run it.

**Why it is interesting:** it shows input validation happening before HMAC verification and makes
the dedupe key more predictable. Existing rows are untouched.

**Prove it:** post a signed webhook with `eventId: "bad-id"` and expect `400 VALIDATION_ERROR`; use
`evt_demo_0001` and expect `200`.

---

## Exercise 3 · Filter settlements by status

**Ask:** "Let `GET /integrations/settlements?status=matched` work."

**Where:** `integrations.schema.ts` add an optional `status` enum (`pending|matched|mismatched|failed`),
`integrations.routes.ts` pass it through, `integrations.service.ts` forward it, and
`settlements.repo.ts` add `AND ($2::settlement_status IS NULL OR status = $2)` to `listSettlements`.

**Why it is interesting:** it exercises Zod enum validation through all four layers and uses the
existing `settlement_status` PostgreSQL enum from migration `0001`.

**Prove it:** after `make demo`, `?status=matched` returns the two seeded deposits;
`?status=failed` returns `[]`.

---

## Exercise 4 · Filter provider payments by status

**Ask:** "Let `GET /integrations/payments?status=pending` work."

**Where:** `integrations.schema.ts` add an optional `status` enum
(`pending|authorized|captured|failed|refunded`), `integrations.routes.ts` pass it through,
`integrations.service.ts` forward it to `listProviderPayments()`, and `integrations.repo.ts` add
`AND ($2::provider_payment_status IS NULL OR status = $2)` to the query. The PostgreSQL enum already
exists in migration `0004`, so no schema change is needed.

**Why it is interesting:** it exercises Zod enum validation through all four layers and reuses an
existing database type. It also makes the seeded `captured` payments easy to demonstrate.

**Prove it:** after `make demo`, `?status=captured` returns the two seed payments;
`?status=refunded` returns `[]`.

---

## Exercise 5 · Make the delivery attempt limit explicit per notification

**Ask:** "Retry a notification at most three times, not five."

**Where:** `services/worker/src/config.ts` (`WORKER_MAX_ATTEMPTS` default) and the `runOnce()` call
in `services/worker/src/index.ts`. For the API-side trigger, no change is needed: `runOnce()` already
passes the config to both `publishOutbox()` and `deliverNotifications()`. A focused assertion can be
added to `services/worker/test/worker.test.ts`.

**Why it is interesting:** it shows configuration flowing into both claim queries without touching
business logic, and it is fully reversible with an environment variable.

**Prove it:** `WORKER_MAX_ATTEMPTS=3 make worker-run` (or the one-cycle command in `DEMO.md`) and
confirm the `attempts` column never exceeds 3 for a failing recipient.

---

## If the evaluator asks for something else

Keep the same boundaries: the API records facts and validates input, the worker formats and
delivers, and PostgreSQL enforces uniqueness/invariants. Add a new numbered migration for schema
work (`0007_*.sql` is the next free number), a focused test beside the code, and run
`pnpm --filter @fincore/api test`, `pnpm --filter @fincore/worker test` and `make check`.
