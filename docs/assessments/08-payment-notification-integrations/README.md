# Assessment 08 · Payment and notification integrations

**Objective (from the brief).** Integrate with an external payment world safely: record provider
payments, accept signed webhooks without double-processing, queue notifications instead of sending
them inline, and reconcile settlements against the ledger with an auditable result.

## What was built

The integration module is the boundary between FinCore and systems it does not control. The API
records and validates; a separate worker performs delivery. Every external call is represented by a
database row first.

| Area               | Implementation                                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Payment initiation | `modules/integrations/integrations.service.ts`: `POST /integrations/payments` for a **posted** transaction, plus a `payment.requested` outbox event |
| Payment records    | `provider_payments` in `0004_api_domain.sql`; unique on `(provider, provider_payment_id)` and `(provider, idempotency_key)`                         |
| Signed webhooks    | `POST /integrations/webhooks`: HMAC-SHA256 over the **exact raw body**, `sha256=` prefix optional, `timingSafeEqual` comparison                     |
| Webhook dedupe     | `provider_webhook_events` unique on `(provider, event_id)`; `recordWebhook()` uses `ON CONFLICT`                                                    |
| Status transitions | `pending → authorized → captured / failed → refunded`; terminal states `captured`, `refunded`, `failed` are never overwritten by a late webhook     |
| Notifications API  | `GET /integrations/notifications` for staff roles; rows in `notifications`, delivery never happens in the request                                   |
| Settlements        | `POST`/`GET /integrations/settlements` with decimal-string money and ISO timestamps                                                                 |
| Reconciliation     | `POST /integrations/reconciliation?provider=...&periodStart=...&periodEnd=...`; joins settlement id to transaction reference, currency and amount   |
| Audit              | `payments.initiated` and `settlements.recorded` rows via `modules/audit/audit.repo.ts`                                                              |
| Outbox             | `lib/outbox.ts` inserts events on the caller's transaction; worker `src/outbox.ts` queues notifications and marks events published                  |
| Delivery           | `services/worker/src/notifications.ts`: local adapter writes `local-<notification.id>`; failures increment `attempts`, capped in config             |
| Coordination       | `services/worker/src/leader.ts`: optional Redis lock; `FOR UPDATE SKIP LOCKED` in both worker queries is what actually prevents double work         |
| Synthetic data     | `db/seeds/dev_seed.sql` seeds captured provider payments, matched settlements and a risk-free demo period                                           |

## Why these choices

- **Record first, call later.** `initiatePayment()` writes the payment inside a transaction with an
  outbox event and audit row. Delivery is a separate concern, so a timeout in the provider world
  cannot leave a half-created payment record.
- **Sign the bytes, not the parsed object.** `express.json({ verify })` in `http/app.ts` keeps
  `request.rawBody`. Re-serialising JSON would change whitespace/key order and break a provider's
  signature. The comparison uses `timingSafeEqual` to avoid a timing oracle.
- **Dedupe at the database.** The unique `(provider, event_id)` constraint is the final arbiter of
  "already seen". `applyWebhookStatus()` only runs inside the same transaction as the event insert,
  and terminal payment states are skipped by the `UPDATE ... WHERE status NOT IN (...)` guard.
- **Webhooks need no session.** They are authenticated by signature, not by a user token, so
  `POST /integrations/webhooks` intentionally has no `requireAuth` middleware. All other integration
  routes require a token and a permission.
- **Notifications are a queue, not an inline call.** A request never waits on email/SMS. The worker
  claims queued rows with `FOR UPDATE SKIP LOCKED`, and a failed delivery leaves the row `failed`
  with a higher attempt count instead of losing it.
- **Reconciliation compares exact facts.** Settlements carry the transaction reference; the query
  joins on reference **and** currency **and** amount. Equality is decimal equality, not a rounded
  float. Each run is persisted in `reconciliation_runs` with matched/mismatched counts.
- **Redis is optional.** Leader election only avoids waking every worker on every tick. If Redis is
  unavailable the worker logs a warning and continues in database-only mode, which is still safe.

## Acceptance-criteria mapping

| Criterion                                                       | Evidence                                                                                                                          |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Can be run from documented setup                                | `make demo`, API process, worker one-cycle command in `DEMO.md`                                                                   |
| Business behaviour enforced by the backend, not the interface   | HMAC, status guards and reconciliation live in `integrations.service.ts` / `settlements.repo.ts`                                  |
| Automated tests pass and results are included                   | `pnpm --filter @fincore/api test`, `pnpm --filter @fincore/worker test`, `make check`; Test output is captured in TEST-REPORT.txt |
| Invalid input and failure conditions handled with useful errors | Invalid signature `401`, non-posted payment `409`, bad query/amount `400`, unknown payment `404`                                  |
| Learner can explain and modify during review                    | `REVIEW-QA.md`, `PRACTICE-CHANGES.md`, `DEMO.md`                                                                                  |

## How to verify in one minute

```bash
cd /Users/pankaj/baishnviProject
make demo
# start the API as shown in DEMO.md, log in as finance@fincore.test
curl -s -X POST "http://127.0.0.1:4100/v1/integrations/reconciliation?provider=sandbox&periodStart=2026-01-01T00:00:00Z&periodEnd=2027-01-01T00:00:00Z" \
  -H "authorization: Bearer $ACCESS" | jq '.data | {matchedCount, mismatchedCount}'
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://127.0.0.1:4100/v1/integrations/webhooks \
  -H 'content-type: application/json' -d '{"provider":"sandbox","eventId":"x","payload":{}}'
```

Expected: `matchedCount` is `2`, `mismatchedCount` is `0` for the seeded sandbox period; the
unsigned webhook returns `401`.

## Known limitations (honest list)

- There is no real provider or external queue. Payment initiation records intent and an outbox event;
  no HTTP call to a payment gateway is made.
- Webhook verification is synchronous but the _business effect_ is just a status update. There is no
  asynchronous webhook queue, no provider IP allow-list and no replay window check beyond event id.
- Notification delivery is a local adapter that writes `local-<notification.id>` into the database.
  No real email or SMS is sent and no credentials are used.
- Reconciliation matches by exact reference/currency/amount. It does not implement partial
  settlements, fees, refunds matching or a provider statement API.
- `GET /integrations/notifications` is staff-only; customers cannot see their own notification rows
  through this route.
- All data is synthetic. Docker/Compose manifests exist under `deploy/` but images may not have been
  built locally; the demo uses local processes. There is no `git` repository by request.
- `make check` includes the Python suite, which requires the virtualenv created by
  `make python-install` (part of `make install`).
