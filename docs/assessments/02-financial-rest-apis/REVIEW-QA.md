# Review questions · Assessment 02

Answers are written the way they should be spoken: short, concrete, pointing at a file.

**1. Which routers does the API expose, and where are they wired?**
`services/api/src/http/app.ts` mounts `/auth`, `/accounts`, `/beneficiaries`, `/transfers`,
`/transactions`, `/disputes`, `/integrations`, `/risk`, `/users` and `/ops`. Each is mounted twice:
once at the bare path and once under `/v1`, using the same router instance.

**2. Why mount both `/accounts` and `/v1/accounts`?**
The frontend was built before the API and calls the bare paths (`apps/web/lib/api-client.ts`). The
`/v1` prefix makes the versioned surface explicit without a second implementation. `/health` and
`/ready` stay unprefixed because they are process probes, not domain resources.

**3. What exactly does `requireAuth` check?**
`http/middleware/authenticate.ts` requires a `Bearer` header, verifies the JWT with
`modules/identity/tokens.ts`, looks up the session with `sessions.repo.ts`, rejects revoked or
expired sessions and locked/disabled users, then updates `last_used_at`. Nothing is trusted from the
token alone.

**4. Where is RBAC defined?**
`services/api/src/modules/identity/rbac.ts`. It is a positive permission matrix per role;
`requirePermission('transfers:create')` in a route asks `can(user.role, permission)`. Unlisted
permissions are denied for everyone, including `platform_admin`.

**5. What is step-up, and where is it enforced?**
A short-lived second factor on the _session_, not a new token. `POST /auth/step-up/start` and
`/auth/step-up/verify` are in `identity.routes.ts`; `requireStepUp` in
`http/middleware/authenticate.ts` guards `POST /transactions/:transactionId/confirm` in
`transactions.routes.ts`. Without it the caller gets `403 STEP_UP_REQUIRED`.

**6. How are request bodies validated?**
Each module has a Zod schema, for example `transfers.schema.ts` and `disputes.schema.ts`.
`http/middleware/validate.ts` runs `safeParse` on body, query or params, returns
`VALIDATION_ERROR` with `{path, message}` details, and replaces the parsed value before the handler
runs.

**7. What does an error response look like?**
`http/middleware/error-handler.ts` emits `{ error: { code, message, details? }, requestId }` for
known `AppError`s, a `VALIDATION_ERROR` for malformed JSON, `NOT_FOUND` for unknown routes and a
generic `INTERNAL_ERROR` for anything unexpected. Stack traces stay in the logs.

**8. Why is there a `requestId` on every response?**
`http/middleware/request-id.ts` accepts a valid inbound `x-request-id` (8–64 safe characters) or
generates a UUID, sets the response header and stores it on the Express request. Services pass it
to `recordAudit()` in `modules/audit/audit.repo.ts`, so a support ticket can be tied to a ledger
event.

**9. How is money represented in a request?**
As a decimal **string** with at most four places, e.g. `"125.5000"`. `transfers.schema.ts` checks
the regex; `lib/money-db.ts` and `packages/shared/src/money.ts` parse it into BigInt units.
`NUMERIC` from PostgreSQL is read as a string too, so no JavaScript `number` is involved.

**10. Which endpoint actually moves money?**
`POST /transfers`. It is protected by `transfers:create`, and the write path in
`transfers.service.ts` claims an idempotency key, locks wallets, checks available balance, posts a
balanced entry pair, bumps versions, enqueues an outbox event and writes an audit row in one
transaction. The consistency reasoning is in Assessment 07.

**11. How does a customer stay inside their own data?**
`assertCustomerAccess()` in `accounts.service.ts` compares `user.customerId` with the row's
customer for non-staff roles. The same pattern appears in `transactions.service.ts` and
`disputes.service.ts`. Staff can query by `customerId`; a customer who supplies someone else's id
gets `NOT_FOUND`, not `FORBIDDEN`, so ids cannot be enumerated.

**12. Which tables back the new resources?**
`db/migrations/0004_api_domain.sql` adds `beneficiaries`, `disputes`, `dispute_messages`,
`provider_payments`, `provider_webhook_events`, `settlement_matches`, `reconciliation_runs` and
`notifications`. `0005` adds idempotency/outbox objects and `0006` adds `risk_assessments`.
Existing migrations are never edited; the runner checks checksums in `src/db/migrate.ts`.

**13. What happens if validation passes but the business rule fails?**
The service raises `AppError` with a stable code: `CONFLICT` for insufficient balance, a closed
dispute or a used idempotency key; `NOT_FOUND` for a missing row; `FORBIDDEN` for role/customer
scope. The error handler renders it with the same envelope as a validation failure.

**14. How would you add a new endpoint during the review?**
Add the Zod schema in `<module>.schema.ts`, a service function in `<module>.service.ts`, the route
in `<module>.routes.ts` with `requireAuth` plus `requirePermission`, a new permission entry in
`rbac.ts` if needed, and a test. If storage changes, add a **new numbered migration**; never edit
an applied one.

**15. How is this verified?**
`pnpm --filter @fincore/api test` for the API/database suite, `make check` for lint, typecheck and
all tests, and `make demo` to rebuild synthetic data. Test output is captured in TEST-REPORT.txt.
The HTTP walkthrough is `DEMO.md`.

**16. What is not real here?**
No real bank or provider is contacted, no real email or SMS is sent, and every seeded person and
balance is fictional. There is no generated OpenAPI spec and no git history (by request). Docker
manifests exist under `deploy/`, but the images may not have been built locally; the demo runs the
API directly.
