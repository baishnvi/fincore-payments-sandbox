# Review questions · Assessment 08

Answers are written the way they should be spoken: short, concrete, pointing at a file.

**1. Which integration endpoints exist, and who may call them?**
`integrations.routes.ts` exposes `POST`/`GET /integrations/payments`, `GET /payments/:paymentId`,
`POST /webhooks`, `GET /notifications`, `POST`/`GET /settlements` and `POST /reconciliation`. All
except the webhook require a Bearer token: payments and settlements need `payments:manage` /
`settlements:manage`, notifications need `notifications:read`. The matrix is in
`modules/identity/rbac.ts`.

**2. Why does the webhook route have no `requireAuth`?**
A provider cannot present a FinCore session. It authenticates with the HMAC signature in
`x-provider-signature`. `receiveWebhook()` in `integrations.service.ts` verifies it _before_ opening
a transaction, so an invalid signature writes nothing.

**3. What exactly is signed?**
The exact bytes of the request body. `express.json({ verify })` in `http/app.ts` stores
`buffer.toString('utf8')` in `request.rawBody`, and `verifySignature()` computes
`createHmac('sha256', secret).update(rawBody).digest()`. Re-stringifying the parsed JSON would break
the signature whenever whitespace or key order differs.

**4. How is the secret configured and compared?**
`PROVIDER_WEBHOOK_SECRET` is validated by `config/env.ts` (at least 32 characters, not `CHANGE_ME`).
The optional `sha256=` prefix is stripped, the hex is length-checked, and `timingSafeEqual()` from
`node:crypto` compares the bytes. Failure is `401 UNAUTHORIZED`, message `Invalid provider
signature`.

**5. How are duplicate webhooks handled?**
`recordWebhook()` in `integrations.repo.ts` inserts into `provider_webhook_events` with
`ON CONFLICT (provider, event_id) DO UPDATE`. The unique constraint in migration `0004` is the
arbiter; the transaction still runs, but no second row is created. Tests in
`services/api/test/integrations.test.ts` cover a repeated event id.

**6. Can a late webhook reverse a captured payment?**
No. `applyWebhookStatus()` only calls `updateProviderPaymentStatus()` for recognised statuses and a
known `(provider, providerPaymentId)`; the SQL has
`WHERE status NOT IN ('captured', 'refunded', 'failed')`. The webhook row is still recorded, so the
event is not lost or treated as an error.

**7. What initiates a payment, and what does it write?**
`initiatePayment()` looks up a **posted** transaction (404 if unknown, 409 otherwise), then in one
transaction inserts `provider_payments` (status `pending`), enqueues a `payment.requested` outbox
event and appends a `payments.initiated` audit row. The unique keys are
`(provider, provider_payment_id)` and `(provider, idempotency_key)` in migration `0004`.

**8. Does a repeated payment idempotency key replay the first response?**
No. Unlike transfers, there is no stored-response replay here; the database uniqueness key prevents
a duplicate row but a repeat reaches the insert and fails. This is an honest limitation, not a
claimed feature. Transfer idempotency in Assessment 07 is the fully replayable implementation.

**9. Why are notifications queued instead of sent inline?**
Because a request should not wait on an external provider, and because a failure must be retryable.
`lib/outbox.ts` writes the event with the business transaction; `services/worker/src/outbox.ts`
turns it into a `notifications` row and marks the event published in one transaction. Delivery is a
second, separately claimed step.

**10. What templates exist, and where does the content come from?**
TEMPLATES in `services/worker/src/outbox.ts`: `transfer.posted`, `dispute.opened` and
`payment.requested`. They read fields from the event payload (for example `reference` and
`paymentId`) and produce a subject plus body. If no template matches, or there is no `actorUserId`
with an email, the event is marked published with `skipped` counted rather than failing forever.

**11. How do two worker instances avoid double work?**
Both `publishOutbox()` and `deliverNotifications()` use `FOR UPDATE SKIP LOCKED` on their claim
queries. A claimed row is locked to that transaction. The Redis lock in `leader.ts` is optional and
only reduces how often every worker wakes; if Redis is down, `acquire()` returns true and the
database remains the coordinator.

**12. What happens on a failed delivery?**
`deliverNotifications()` increments `attempts`, leaves the row `failed`, and logs a structured
warning. The row is eligible again on the next cycle while `attempts < maxAttempts` (default 5,
configured in `worker/src/config.ts`). The local adapter in `notifications.ts` rejects recipients
without an `@`; successful delivery writes `provider_message_id = local-<notification.id>`.

**13. How does outbox retry backoff work?**
The catch branch in `outbox.ts` sets
`available_at = now() + (LEAST(attempts + 1, 5) * interval '5 seconds')` and status `failed`. It is
a simple, deterministic backoff; no jitter and no dead-letter queue.

**14. How does reconciliation decide a match?**
`reconcileProvider()` in `settlements.repo.ts` joins on `t.reference = s.provider_settlement_id`
**and** matching `currency` **and** equal `amount`, filtered by provider and settlement time. It
returns matched references and mismatched settlement ids, and inserts a `reconciliation_runs` row
with both counts. It does not change the settlement status.

**15. What can go wrong with settlement input?**
`settlementSchema` requires a decimal string of at most four places, a three-letter currency and an
ISO datetime; `addSettlement()` additionally parses the date and money. Reconciliation validates
that `periodEnd > periodStart`. Failures are `400 VALIDATION_ERROR`.

**16. Are any external systems real?**
No. Provider payments are local records, webhooks are supplied by the reviewer, notifications are
written by a local adapter, and reconciliation reads seeded rows. All people, balances and provider
ids are synthetic. There is no git repository by request, and Docker/Compose images may not have
been built locally.

**17. How is this assessment verified?**
`pnpm --filter @fincore/api test` for HTTP/database behaviour,
`pnpm --filter @fincore/worker test` for outbox/delivery, and `make check` for the full gate. Test
output is captured in TEST-REPORT.txt. `DEMO.md` gives the live walkthrough, including a real HMAC
computed with `openssl`.

**18. What small change could you make on request?**
See `PRACTICE-CHANGES.md`: examples include a new webhook event type, a notification filter, a
reconciliation note field, a delivery-log column (new migration) and a stricter webhook event id
format. Each names the file that owns the rule.
