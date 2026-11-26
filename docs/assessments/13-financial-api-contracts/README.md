# Assessment 13 · Financial API contracts

**Objective (from the brief).** Define and defend the contracts at the HTTP boundaries: exact money
representation, predictable success/error envelopes, request correlation, schema validation, and
typed clients that fail loudly when a response does not match what they expect.

## What was built

Two APIs with deliberately different but internally consistent contracts: the Express domain API and
the FastAPI analytics API. The frontend has its own view models and parsers rather than trusting
`any`.

| Area                     | Implementation                                                                                                                                                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Success envelope         | Every domain route returns `{ data, requestId }`; health probes return `{ status }` directly (`http/app.ts`)                                                                                                                         |
| Error envelope           | `{ error: { code, message, details? }, requestId }` from `http/middleware/error-handler.ts`; unknown errors become generic `INTERNAL_ERROR`                                                                                          |
| Error codes              | `ErrorCode` union in `lib/errors.ts`: `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `INVALID_CREDENTIALS`, `ACCOUNT_LOCKED`, `INVALID_MFA_CODE`, `SESSION_EXPIRED`, `STEP_UP_REQUIRED`, `INTERNAL_ERROR` |
| Request correlation      | `http/middleware/request-id.ts` accepts a valid `x-request-id` or generates a UUID; it is echoed on the response and used in audit rows                                                                                              |
| Versioned surface        | Ten domain routers mounted at `/<name>` and `/v1/<name>` in `http/app.ts`; same handlers, no duplicate logic                                                                                                                         |
| Input contracts          | Zod schemas per module (`transfers.schema.ts`, `integrations.schema.ts`, `risk.schema.ts`, …) via `validateBody/Query/Params`                                                                                                        |
| Money on the wire        | Decimal strings such as `"125.5000"` only; regex plus `parseMoneyInput()` in `lib/money-db.ts`; `NUMERIC(p,4)` in PostgreSQL; BigInt in the app                                                                                      |
| Transfer contract        | `TransferInput` / `TransferResult` in `transfers.service.ts`; result includes both `id` and `transactionId`, a reference, exact amount, kind and version                                                                             |
| Risk contracts           | API `GET /risk/score?customerId=` returns `RiskScoreView`; `POST /risk/score` proxies a signals body and returns the analytics response                                                                                              |
| Analytics contracts      | Pydantic v2 models in `services/analytics/src/fincore_analytics/schemas.py`: `extra="forbid"`, `strict=True`, money/rates as strings, four-place output                                                                              |
| Analytics error contract | `{"error":{"code","message","field"}}` from `errors.py`; stable `ErrorCode` enum, including `PRECISION_ERROR`, `INVALID_MONEY`, `SCORE_NOT_FOUND`                                                                                    |
| Analytics OpenAPI        | FastAPI generates `/openapi.json` and `/docs` from response models in `services/analytics/src/fincore_analytics/app.py`                                                                                                              |
| Client view models       | `apps/web/lib/api-contracts.ts` defines UI-facing shapes; `api-parse.ts` validates unknown JSON and converts strings to `Money` with `money()`                                                                                       |
| Client error model       | `apps/web/lib/api-errors.ts` (`ApiClientError`) carries `code`, `status`, `requestId`; `describeApiError()` keeps raw bodies out of the UI                                                                                           |
| Client contract tests    | `apps/web/lib/api-client.test.ts` proves decimal-string transfer amounts, BigInt money parsing and typed network errors                                                                                                              |

## Why these choices

- **One envelope per API.** Clients can branch on an `error.code` without parsing prose, and every
  failure carries the same `requestId` as the response header. The analytics API uses a different,
  documented envelope (`field` instead of `details`) because it is a separate service.
- **Strings for money, not JSON numbers.** A JSON number loses precision in JavaScript before the
  server sees it. Zod/Pydantic regexes and BigInt/Decimal parsers keep four decimal places exact in
  requests, responses and the database.
- **Validate at the edge, decide in the service.** Zod schemas reject malformed shape; services
  raise business errors (`CONFLICT` for an overdraft, `NOT_FOUND` for a missing row); the error
  handler renders both with the same envelope.
- **Version in the path, not in a header.** `/v1/...` points at the same router instance as the bare
  path, so there is only one implementation to evolve. Probes stay unversioned because they are
  not domain contracts.
- **Generated docs where the framework supports it.** FastAPI response models produce a real
  OpenAPI document for `/calculations/*` and `/risk/*`. The Express API has no generated spec; its
  contract is the Zod schemas, TypeScript result types and these evidence files.
- **Parse, do not cast.** `apps/web/lib/api-parse.ts` checks that fields exist and have the right
  types, then builds `Money`. A malformed response becomes a visible `ApiClientError` instead of
  `undefined` money reaching the render layer.
- **Keep backward-compatible aliases when a client needs one.** `TransferResult.id` exists because
  the web client calls the transaction id `id`; the API also returns `transactionId` and `reference`.

## Acceptance-criteria mapping

| Criterion                                                       | Evidence                                                                                                                       |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Can be run from documented setup                                | `make demo`, `make analytics-run`, commands in `DEMO.md`                                                                       |
| Business behaviour enforced by the backend, not the interface   | Zod/Pydantic schemas and service-level errors are server-side; UI parsers only consume them                                    |
| Automated tests pass and results are included                   | `pnpm --filter @fincore/api test`, `pnpm --filter @fincore/web test`, `make check`; Test output is captured in TEST-REPORT.txt |
| Invalid input and failure conditions handled with useful errors | Stable codes + `details`/`field` paths demonstrated in `DEMO.md` and `REVIEW-QA.md`                                            |
| Learner can explain and modify during review                    | `REVIEW-QA.md`, `PRACTICE-CHANGES.md`, `DEMO.md`                                                                               |

## How to verify in one minute

```bash
cd /Users/pankaj/baishnviProject
make demo
pnpm --filter @fincore/api exec tsx src/server.ts &
sleep 2
curl -si -H 'x-request-id: review-contract-01' http://127.0.0.1:4100/health \
  | grep -i 'x-request-id\|status'
curl -s -X POST http://127.0.0.1:4100/v1/transfers -H 'content-type: application/json' \
  -d '{"fromAccountId":"bad","amount":12.5,"currency":"INR","idempotencyKey":"short"}' \
  | jq '{code: .error.code, details: .error.details, requestId}'
```

Expected: the response header `x-request-id: review-contract-01` is echoed; the invalid request
returns `VALIDATION_ERROR` with details for each bad field and a request id.

## Known limitations (honest list)

- The Express API has **no generated OpenAPI document**. Zod schemas are validated at runtime but
  are not converted to a spec; only FastAPI exposes `/openapi.json` and `/docs`.
- The frontend client is handwritten. Its `parseTransferReceipt()` expects `createdAt` and a string
  `toAccountId`, but `TransferResult` has no `createdAt` and sets `toAccountId` to `null` for a
  beneficiary payout. `TransferRequest` also requires `toAccountId`, so the UI cannot express an
  external payout. These are known, documented drifts, not hidden compatibility layers.
- Some parsers deliberately tolerate aliases (`name`/`label`, `maskedNumber`/`number`) from an
  earlier frontend prototype. They are defensive, not a formal contract.
- Analytics errors have a different shape from domain errors (`field` vs `details`, no request id).
  Clients must know which API they are calling.
- No schema version negotiation or consumer-driven contract tests are in place; changes must be
  reviewed against `api-contracts.ts` and the Zod/Pydantic schemas manually.
- All data is synthetic. Docker/Compose manifests exist under `deploy/` but images may not have been
  built locally; the demo uses local processes. There is no `git` repository by request.
- `make check` includes the Python suite; it needs the virtualenv created by `make python-install`
  (part of `make install`).
