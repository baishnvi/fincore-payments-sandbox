# Assessment 02 · Financial REST APIs

**Objective (from the brief).** Expose the FinCore domain as a typed, secure HTTP API: resources for
accounts, beneficiaries, transfers, transactions, disputes, payments and users, with validation,
authentication, authorization, stable errors and exact money on the wire.

## What was built

An Express application that is the only HTTP front door to the ledger and the rest of the domain.
Business rules stay in services and PostgreSQL; routes only describe the HTTP shape.

| Area                 | Implementation                                                                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Router wiring        | `services/api/src/http/app.ts` mounts ten routers under both `/<name>` and `/v1/<name>`                                                |
| Health and readiness | `GET /health`, `GET /ready` in `app.ts`; `/ready` checks the database pool                                                             |
| Authentication       | `POST /auth/login` → MFA challenge → `POST /auth/mfa/verify` → Bearer JWT; refresh, logout, `/auth/me`, step-up in `modules/identity/` |
| Authorization        | `modules/identity/rbac.ts` permission matrix; `requireAuth` + `requirePermission` middleware in `http/middleware/authenticate.ts`      |
| Accounts             | `GET /accounts`, `GET /accounts/:accountId` backed by `account_available_balances`                                                     |
| Beneficiaries        | `GET`/`POST`/`GET :id` in `modules/beneficiaries/`; only the last four digits are stored                                               |
| Transfers            | `POST /transfers` in `modules/transfers/`; idempotent, atomic posting (full detail in Assessment 07)                                   |
| Transactions         | `GET /transactions`, statement, detail and step-up-protected confirmation in `modules/transactions/`                                   |
| Disputes             | `GET`/`POST`/`GET :id`/`PATCH :id` with an append-only message trail in `modules/disputes/`                                            |
| Integrations         | Payments, settlements, reconciliation, notifications and signed webhooks in `modules/integrations/` (Assessment 08)                    |
| Risk and users       | `POST /risk/score` proxies the analytics service; `GET/PATCH /users` is platform-admin only                                            |
| Input validation     | Zod schemas in every module plus `validateBody`, `validateQuery`, `validateParams` in `http/middleware/validate.ts`                    |
| Error contract       | `lib/errors.ts` defines stable codes; `http/middleware/error-handler.ts` returns `{ error, requestId }` and never leaks stack traces   |
| Request correlation  | `http/middleware/request-id.ts` accepts a valid `x-request-id` or generates one, echoes it on the response and passes it to audit rows |
| Money on the wire    | Decimal strings such as `"125.5000"`; `lib/money-db.ts` converts them to/from BigInt; PostgreSQL stores `NUMERIC` with scale 4         |
| Persistence          | `db/migrations/0004_api_domain.sql` adds API-owned tables; `0005` and `0006` add transfer/risk objects without editing applied history |

## Why these choices

- **Layered modules.** `<module>.routes.ts` owns status codes, `<module>.service.ts` owns
  orchestration and `<module>.repo.ts` owns SQL. A reviewer can trace one concern without reading
  the whole service.
- **One response envelope.** Success is `{ data, requestId }`; failure is
  `{ error: { code, message, details? }, requestId }`. Clients can branch on `code` instead of
  parsing prose.
- **Deny by default.** `PERMISSION_MATRIX` in `rbac.ts` lists what each role _may_ do; an unlisted
  permission is absent for everyone, including a platform administrator.
- **Two route prefixes.** The unprefixed routes keep the early frontend working; the `/v1` copies
  make the versioned surface explicit. Both point at the same routers, so there is no second
  implementation to keep in sync.
- **Exact money at every boundary.** JSON amounts are strings validated by regex and BigInt
  parsing. A JavaScript `number` is never used for an amount, so `0.1 + 0.2` cannot enter the API.
- **The database still decides.** Constraints and deferred triggers from Assessments 03, 05 and
  07 remain the last line of defence even if a handler is wrong.
- **Audit by default.** Mutations pass `requestId` into `recordAudit()` (`modules/audit/audit.repo.ts`),
  so an API response can be tied to a database row.

## Acceptance-criteria mapping

| Criterion                                                       | Evidence                                                                                                                          |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Can be run from documented setup                                | `README.md` quick start, `make demo`, `pnpm --filter @fincore/api exec tsx src/server.ts`                                         |
| Business behaviour enforced by the backend, not the interface   | All rules live in services, middleware and SQL; the UI is a separate, presentation-only app                                       |
| Automated tests pass and results are included                   | `pnpm --filter @fincore/api test`, `make check`; Test output is captured in TEST-REPORT.txt                                       |
| Invalid input and failure conditions handled with useful errors | Zod `VALIDATION_ERROR` details, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `STEP_UP_REQUIRED`; see `DEMO.md` steps 5–6 |
| Learner can explain and modify during review                    | `REVIEW-QA.md`, `PRACTICE-CHANGES.md`, `DEMO.md`                                                                                  |

## How to verify in one minute

```bash
cd /Users/pankaj/baishnviProject
make demo
pnpm --filter @fincore/api exec tsx src/server.ts &
curl -s http://127.0.0.1:4100/health
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4100/v1/accounts
```

Expected: health returns `{"status":"ok"}`; the unauthenticated accounts call returns `401`.
The versioned prefix applies to domain routers, not to the raw `/health` and `/ready` probes.
The full login/transfer walkthrough is in `DEMO.md`.

## Known limitations (honest list)

- There is no generated OpenAPI document. The contract is expressed by Zod schemas, TypeScript
  response types and this evidence folder; see Assessment 13 for the known client drift.
- The frontend client in `apps/web/lib/api-client.ts` is handwritten, not generated from these
  routes. Most shapes line up (including `GET /risk/score?customerId=` and the transfer `id`), but
  `parseTransferReceipt()` expects `createdAt` and a non-null `toAccountId`, which the API result in
  `transfers.service.ts` does not always provide. The known drift is catalogued in Assessment 13.
- Provider and notification calls use local sandbox adapters; no real provider credentials or
  email/SMS delivery are involved.
- Docker and Compose manifests exist under `deploy/`, but the images may not have been built in this
  environment. The demos here run the API as a local process.
- All names, balances and credentials in the seed are synthetic. There is no `git` repository by
  request, so no commit history is claimed.
- `make check` also runs the Python suite; it needs the analytics virtualenv created by
  `make python-install` (included in `make install`).
