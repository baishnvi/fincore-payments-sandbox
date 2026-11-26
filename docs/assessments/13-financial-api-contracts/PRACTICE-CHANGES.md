# Practice changes · Assessment 13

Five small contract edits with a clear owner on each side of the boundary. Keep aliases when a client
depends on them, and never edit an applied migration.

---

## Exercise 1 · Add a response version header to the domain API

**Ask:** "Advertise the contract version on every domain response."

**Where:** `services/api/src/http/middleware/request-id.ts` — set `x-api-version: 1` next to the
request id header. If it should be configurable, add `apiVersion` to `AppConfig` in
`config/env.ts` and pass it from `http/app.ts`.

**Why it is interesting:** it is one cross-cutting change in middleware, with no route edits. It
shows that the request-id middleware already has the right scope.

**Prove it:** `curl -si http://127.0.0.1:4100/health | grep -i x-api-version`.

---

## Exercise 2 · Accept an optional note on a transfer

**Ask:** "Allow an optional 160-character note on `POST /transfers`."

**Where:** `services/api/src/modules/transfers/transfers.schema.ts` add
`note: z.string().trim().max(160).optional()`; `transfers.service.ts` pass it into the inserted
transaction description or metadata; `apps/web/lib/api-contracts.ts` add the optional field in
`TransferRequest` if the UI should send it. Do not rename `description`.

**Why it is interesting:** additive changes are safe; it exercises schema → service → client type
and shows where validation lives.

**Prove it:** a transfer with `note` of 160 characters succeeds, 161 returns `VALIDATION_ERROR`, and
existing requests without `note` still work.

---

## Exercise 3 · Fix the transfer receipt drift in the web client

**Ask:** "Make the browser receipt accept the real API response."

**Where:** `apps/web/lib/api-contracts.ts` make `toAccountId` optional (`string | null`), and
`apps/web/lib/api-parse.ts` in `parseTransferReceipt()` use `readOptionalString()` for
`toAccountId`, fall back to `reference` for display when `createdAt` is absent, and keep `id`
required. Add a case to `apps/web/lib/api-client.test.ts`.

**Why it is interesting:** it is a client-only, backward-compatible repair: the API result in
`transfers.service.ts` stays unchanged, and beneficiary payouts stop breaking the parser.

**Prove it:** `pnpm --filter @fincore/web test` passes with a fixture where `toAccountId` is `null`
and `createdAt` is missing.

---

## Exercise 4 · Add an explicit analytics error code for unknown fields

**Ask:** "Return `INVALID_REQUEST` with the field name for extra fields."

**Where:** `services/analytics/src/fincore_analytics/errors.py` already maps Pydantic validation to
`INVALID_REQUEST`; extend `problem_from_validation()` to prefer `loc` from the first error when
`ctx` has no calculation exception, and add a test in
`services/analytics/tests/test_calculations_api.py` posting an extra key such as `typo`.

**Why it is interesting:** `ApiModel` sets `extra="forbid"` in `schemas.py`, so the failure already
exists; this change makes the error more actionable without changing status codes.

**Prove it:** `make test-python` passes and the response contains `code: "INVALID_REQUEST"` and
`field: "typo"`.

---

## Exercise 5 · Echo the analytics request id in an error

**Ask:** "Include the caller's `x-request-id` in analytics errors."

**Where:** `services/analytics/src/fincore_analytics/errors.py` — extend `Problem.payload()` with a
request id captured from the `Request` in each registered handler, and extend the test helper that
asserts error shape in `services/analytics/tests/test_calculations_api.py`. Keep the existing
`code`/`message`/`field` keys: add, do not remove.

**Why it is interesting:** it aligns the two error envelopes without breaking existing consumers,
and it shows how exception handlers receive the request object.

**Prove it:** `curl -si -H 'x-request-id: analytics-01' -X POST .../calculations/fee` with a bad body
shows the same id in the response and in the error JSON; `make check` stays green.

---

## If the evaluator asks for something else

Start from the owning schema: Zod for the Express API, Pydantic for analytics, `api-contracts.ts`
plus `api-parse.ts` for the browser. Add optional fields before required ones, keep aliases such as
`TransferResult.id`, update tests next to the code, and run `pnpm --filter @fincore/api test`,
`pnpm --filter @fincore/web test`, `make test-python` and `make check`. If storage changes, add a new
numbered migration (`0007_*.sql` is the next free number) rather than editing an applied file.
