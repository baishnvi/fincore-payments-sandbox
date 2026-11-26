# Practice changes · Assessment 02

The evaluator may ask for a small change during the review. These five are realistic, each touches a
different layer, and none requires editing an applied migration. Practise them once; each takes a
few minutes.

---

## Exercise 1 · Limit the transaction list

**Ask:** "`GET /transactions` should accept `?limit=` with a maximum of 50."

**Where:** `services/api/src/modules/transactions/transactions.schema.ts` (add
`limit: z.coerce.number().int().min(1).max(50).optional()`), `transactions.routes.ts` (pass it on),
`transactions.service.ts` and `transactions.repo.ts` (add `LIMIT $2` to `listTransactions`).

**Why it is interesting:** it shows the full request path: Zod converts the query string, the
service passes a typed value, and the repository owns the SQL. Default to 50 so existing callers do
not change behaviour.

**Prove it:** call `GET /v1/transactions?limit=2` with a customer token and expect two rows; call
`?limit=51` and expect `400 VALIDATION_ERROR`.

---

## Exercise 2 · Add a response version header

**Ask:** "Every API response should advertise the contract version."

**Where:** `services/api/src/http/middleware/request-id.ts` — set `x-api-version: 1` alongside the
request id header. If the value should be configurable, read it from `AppConfig` in
`config/env.ts` and pass the middleware a dependency in `http/app.ts`.

**Why it is interesting:** it is a cross-cutting concern in one middleware, with no change to any
route handler.

**Prove it:** `curl -si http://127.0.0.1:4100/health | grep -i x-api-version` shows the new header.

---

## Exercise 3 · Reject control characters in descriptions

**Ask:** "Transfer descriptions must not contain newlines or tabs."

**Where:** `services/api/src/modules/transfers/transfers.schema.ts` — add
`.refine((value) => !/[\r\n\t]/.test(value.description ?? ''), { path: ['description'] })` to the
existing Zod object.

**Why it is interesting:** Zod validation is the first line of defence; the database stores the text
as-is, so the rule belongs at the boundary. It also shows that a `refine` can add a rule without a
new field.

**Prove it:** `POST /v1/transfers` with `description: "rent\nnote"` returns `VALIDATION_ERROR`
and no ledger rows are written.

---

## Exercise 4 · Filter accounts by currency

**Ask:** "`GET /accounts?currency=INR` should work for staff and customers."

**Where:** `accounts.schema.ts` (`currency: z.string().regex(/^[A-Z]{3}$/).optional()`),
`accounts.routes.ts`, `accounts.service.ts` (`getAccounts(deps, user, customerId, currency)`), and
`accounts.repo.ts` (`AND ($2::currency_code IS NULL OR a.currency = $2)`).

**Why it is interesting:** it exercises the `currency_code` domain already used by the DB and
reinforces that a customer filter and a staff filter compose rather than override each other.

**Prove it:** `GET /v1/accounts?currency=USD` with a customer token returns `[]`; omitting the
filter still returns the seeded INR wallet.

---

## Exercise 5 · Audit a successful read of the ledger summary

**Ask:** "Record who looked at the trial balance."

**Where:** `services/api/src/modules/ops/ops.routes.ts` — after the two read queries, call
`recordAudit()` with `action: 'ops.ledger_summary.viewed'`, `entityType: 'ops'`, the user id and
`request.requestId`. Pass `deps.logger` if the router dependency needs extending; the identity
deps already include it.

**Why it is interesting:** it reuses the audit helper rather than writing SQL in a route and
demonstrates that reads can be security-relevant too.

**Prove it:** call `GET /v1/ops/ledger-summary` as `finance@fincore.test`, then query
`audit_log WHERE action = 'ops.ledger_summary.viewed'` and expect one new row with that actor.

---

## If the evaluator asks for something else

Use the same shape as the house style in Assessment 03: name the layer that owns the rule, keep the
HTTP handler thin, add or update a Zod schema for input, add a focused test, and run
`pnpm --filter @fincore/api test` plus `make check`. If the change needs storage, add a **new**
numbered migration — `0007_*.sql` is the next free number — because applied files are immutable.
