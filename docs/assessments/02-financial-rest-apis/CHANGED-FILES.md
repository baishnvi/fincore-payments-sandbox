# Files owned by Assessment 02

This evidence pass added only the five files in this folder. The implementation files below are the
ones that make up the REST API in the repository; they are listed here so a reviewer can see the
boundary of the assessment. No application source, test, `.env`, root `README.md`, `Makefile` or
shared assessment index was changed by this documentation pass.

## HTTP shell

| File                                                | Purpose                                                              |
| --------------------------------------------------- | -------------------------------------------------------------------- |
| `services/api/src/http/app.ts`                      | Express app, raw-body capture, router wiring, `/health` and `/ready` |
| `services/api/src/http/context.ts`                  | Request-scoped `requestId` and authenticated-user access             |
| `services/api/src/http/middleware/request-id.ts`    | Accepts or generates a request id and echoes it on the response      |
| `services/api/src/http/middleware/authenticate.ts`  | `requireAuth`, `requirePermission`, `requireStepUp`                  |
| `services/api/src/http/middleware/validate.ts`      | Zod body/query/params middleware                                     |
| `services/api/src/http/middleware/error-handler.ts` | Stable error envelope, 404 fallback, generic 500                     |
| `services/api/src/server.ts`                        | Process entry point and graceful shutdown                            |
| `services/api/src/config/env.ts`                    | Eager config and secret validation                                   |

## Domain modules exposed over HTTP

| File group                                                                   | Purpose                                                        |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `services/api/src/modules/accounts/accounts.{routes,schema,service,repo}.ts` | Wallet reads and customer scoping                              |
| `services/api/src/modules/beneficiaries/beneficiaries.*.ts`                  | Beneficiary CRUD-shaped reads and creation                     |
| `services/api/src/modules/transfers/transfers.*.ts`                          | `POST /transfers` write path (see Assessment 07)               |
| `services/api/src/modules/transactions/transactions.*.ts`                    | Lists, detail, statement and confirmation                      |
| `services/api/src/modules/disputes/disputes.*.ts`                            | Dispute lifecycle and conversation                             |
| `services/api/src/modules/integrations/integrations.*.ts`                    | Payments, webhooks, settlements, notifications (Assessment 08) |
| `services/api/src/modules/risk/risk.{routes,schema,service}.ts`              | `POST /risk/score` proxy to analytics                          |
| `services/api/src/modules/users/users.*.ts`                                  | Platform-admin user administration                             |
| `services/api/src/modules/ops/ops.routes.ts`                                 | `GET /ops/ledger-summary`                                      |
| `services/api/src/modules/identity/identity.routes.ts`                       | Login, MFA, refresh, logout, step-up, profile                  |
| `services/api/src/modules/audit/audit.repo.ts`                               | Append-only audit rows carrying `requestId`                    |

## Shared rules and persistence

| File                                     | Purpose                                                                                 |
| ---------------------------------------- | --------------------------------------------------------------------------------------- |
| `services/api/src/lib/errors.ts`         | One `AppError` type and stable error codes                                              |
| `services/api/src/lib/db.ts`             | Typed query helper and transaction wrapper                                              |
| `services/api/src/lib/money-db.ts`       | Decimal-string ↔ BigInt money boundary                                                  |
| `packages/shared/src/money.ts`           | Exact `Money` and `CurrencyCode` types                                                  |
| `db/migrations/0004_api_domain.sql`      | Beneficiaries, disputes, provider payments, webhooks, notifications, settlement objects |
| `db/migrations/0005_transfer_engine.sql` | Idempotency, outbox, balance view, deferred overdraft guard                             |
| `db/migrations/0006_risk.sql`            | Persisted risk assessments                                                              |
| `db/seeds/dev_seed.sql`                  | Synthetic domain rows used by the demos                                                 |
| `services/api/src/db/seed-users.ts`      | Synthetic users for all five roles                                                      |

Applied migrations are immutable: changes belong in a new numbered file. See
`services/api/src/db/migrate.ts` for the checksum guard.
