# Review questions · Assessment 13

Answers are written the way they should be spoken: short, concrete, pointing at a file.

**1. What does a successful domain API response look like?**
`{ "data": ..., "requestId": "..." }`. Every domain router in `http/app.ts` uses that shape; the
only exceptions are the raw probes `/health` (`{"status":"ok"}`) and `/ready` (`{"status":"ready"}`).

**2. What does a failure look like?**
`{ "error": { "code": "...", "message": "...", "details"?: ... }, "requestId": "..." }`, produced
by `http/middleware/error-handler.ts`. Unknown routes get `NOT_FOUND`; malformed JSON gets
`VALIDATION_ERROR`; unexpected exceptions are logged and rendered as a generic `INTERNAL_ERROR` so
stack traces never leave the process.

**3. Where are the error codes defined?**
`services/api/src/lib/errors.ts` — a TypeScript union with `VALIDATION_ERROR`, `UNAUTHORIZED`,
`FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `INVALID_CREDENTIALS`, `ACCOUNT_LOCKED`, `INVALID_MFA_CODE`,
`SESSION_EXPIRED`, `STEP_UP_REQUIRED` and `INTERNAL_ERROR`, plus `AppError` factories that assign
HTTP statuses.

**4. How does request correlation work?**
`http/middleware/request-id.ts` accepts `x-request-id` matching `[A-Za-z0-9_-]{8,64}` or generates a
UUID with `randomUUID()`. It sets the response header, stores `request.requestId`, and services pass
it to `recordAudit()` in `modules/audit/audit.repo.ts`. The client reads it with `readRequestId()`
in `apps/web/lib/api-parse.ts`.

**5. Why is money a string on the wire?**
A JSON number is parsed by JavaScript as an IEEE-754 double before the server can validate it, so
`0.1` and large sums can drift. Zod regexes (`^\d{1,16}(?:\.\d{1,4})?$`) and `parseMoneyInput()` in
`lib/money-db.ts` accept only decimal strings; the app stores BigInt units of 1/10,000; PostgreSQL
uses `NUMERIC(p,4)`; responses render four-place strings.

**6. Where is the transfer request contract?**
`services/api/src/modules/transfers/transfers.schema.ts`: UUID ids, exactly one of `toAccountId` or
`beneficiaryId`, decimal-string amount, three-letter currency, an optional description and an
idempotency key of 8–120 characters. `validateBody()` replaces `request.body` with the parsed value,
so handlers receive typed input.

**7. What does the transfer response contain?**
`TransferResult` in `transfers.service.ts`: `id` (an alias the browser expects), `transactionId`,
`reference`, `status`, `amount`, `currency`, `kind`, `fromAccountId`, `toAccountId` (nullable),
`beneficiaryId` (nullable) and `version`. The `id` alias is a deliberate compatibility choice.

**8. Why both `/accounts` and `/v1/accounts`?**
`http/app.ts` mounts each router twice on the same instance. Early frontend code calls the bare
paths; `/v1` makes the versioned surface explicit. There is no duplicated handler. Health/readiness
probes are intentionally outside both prefixes.

**9. What contract does the risk API expose?**
`risk.routes.ts` has `GET /risk/score?customerId=<uuid>` returning a persisted `RiskScoreView`
(`customerId`, `score`, `band`, `evaluatedAt`, `reasons`) and `POST /risk/score` with a signals body
validated by `risk.schema.ts`. A customer is always scoped to their own id; staff may query any
customer. `POST` proxies FastAPI and persists the result in `risk_assessments`.

**10. How is the analytics API contract described?**
FastAPI generates `/openapi.json` and `/docs` from the Pydantic response models in
`schemas.py` and the `response_model=` declarations in `routes.py`. Routes cover
`/calculations/{fee,interest,amortize}`, `/risk/score`, `/risk/batch` and
`/risk/explain/{score_id}`. `create_app()` in `app.py` supplies the title and description.

**11. How does the analytics API reject bad money?**
`ApiModel` sets `extra="forbid"` and `strict=True`; `money_string()` in `schemas.py` rejects any
non-string with `InvalidMoneyError` and parses strings through `fincore_calc`. `errors.py` maps that
to `422` with `{"error":{"code":"INVALID_MONEY","message":...,"field":"amount"}}`. Numeric
coercion is impossible.

**12. Why are the two error envelopes different?**
They belong to different services. The Express API uses `details` and always includes a request id;
FastAPI uses a single optional `field` and no request id. Both are stable, documented in this
folder, and consumed by different clients. Unifying them would be a breaking change.

**13. How does the frontend avoid `any`?**
`apps/web/lib/api-contracts.ts` defines view models; `api-parse.ts` checks unknown JSON with small
readers (`isRecord`, `readString`, `readMoney`, `readEnvelope`) and converts money to `Money` with
`money()`; `api-client.ts` is typed and throws `ApiClientError` (`lib/api-errors.ts`) carrying
`code`, `status` and `requestId`. `ErrorSummary.tsx` shows the code/id without raw bodies.

**14. What known drift exists between client and API?**
`parseTransferReceipt()` expects `createdAt` and a string `toAccountId`; `TransferResult` has no
`createdAt` and uses `null` for an external payout. `TransferRequest` in the web app also requires
`toAccountId`, so the UI cannot request a beneficiary payout. Some account parsers accept older
aliases (`name`/`label`, `maskedNumber`/`number`). These are listed in `README.md`, not hidden.

**15. Is there a generated client or OpenAPI spec for the Express API?**
No. Zod schemas are runtime validation, not a spec generator. The contract is defined by the
schemas, TypeScript result types, this folder and the tests. If a generated spec is required, that
is a new piece of work; do not claim it exists.

**16. How would you change a contract safely during the review?**
Add optional fields first, keep existing aliases (as with `TransferResult.id`), update the Zod/Pydantic
schema, the corresponding TypeScript view model and the parser, then add a focused test. For a
database-backed change, add a **new numbered migration**; applied files are immutable per
`services/api/src/db/migrate.ts`. Run `pnpm --filter @fincore/api test`,
`pnpm --filter @fincore/web test` and `make check`.

**17. How is this verified and what is not real?**
Use `DEMO.md`: request-id echo, error envelopes, validation paths, four-place money, `/v1` alias,
generated FastAPI OpenAPI, strict Pydantic money and the frontend tests. Test output is captured in
TEST-REPORT.txt. All data is synthetic; no real provider is contacted; Docker/Compose manifests
exist under `deploy/` but images may not have been built locally; there is no git repository by
request.
