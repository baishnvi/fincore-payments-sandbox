# Files owned by Assessment 13

This evidence pass added only the five files in this folder. The implementation files below define
the HTTP contracts in the repository; they are listed to show the assessment scope. No application
source, test, `.env`, root `README.md`, `Makefile` or shared assessment index was changed by this
documentation pass.

## Express domain API contract

| File                                                           | Purpose                                                             |
| -------------------------------------------------------------- | ------------------------------------------------------------------- |
| `services/api/src/http/app.ts`                                 | Router prefixes, raw-body capture, health probes, envelope assembly |
| `services/api/src/http/context.ts`                             | Request id and auth context augmentations                           |
| `services/api/src/http/middleware/request-id.ts`               | Request id validation/generation and response header                |
| `services/api/src/http/middleware/validate.ts`                 | Zod body/query/params validation middleware                         |
| `services/api/src/http/middleware/error-handler.ts`            | Not-found fallback and single error envelope                        |
| `services/api/src/lib/errors.ts`                               | Stable `ErrorCode` union and `AppError` factories                   |
| `services/api/src/lib/money-db.ts`                             | Decimal string ↔ BigInt boundary and `parseMoneyInput()`            |
| `packages/shared/src/money.ts`                                 | Exact `Money`, `CurrencyCode`, `money()` and formatters             |
| `services/api/src/modules/transfers/transfers.schema.ts`       | Transfer request contract                                           |
| `services/api/src/modules/transfers/transfers.service.ts`      | `TransferInput` / `TransferResult` response shape                   |
| `services/api/src/modules/risk/risk.schema.ts`                 | Risk GET query and POST signals contracts                           |
| `services/api/src/modules/risk/risk.service.ts`                | `RiskScoreView` and analytics response view models                  |
| `services/api/src/modules/integrations/integrations.schema.ts` | Payment/webhook/settlement/reconciliation contracts                 |
| `services/api/src/modules/identity/identity.routes.ts`         | Login challenge, token and step-up response shapes                  |

## FastAPI analytics contract

| File                                                   | Purpose                                                   |
| ------------------------------------------------------ | --------------------------------------------------------- |
| `services/analytics/src/fincore_analytics/app.py`      | App metadata that drives generated OpenAPI and `/docs`    |
| `services/analytics/src/fincore_analytics/routes.py`   | Typed route handlers and `response_model` declarations    |
| `services/analytics/src/fincore_analytics/schemas.py`  | Strict Pydantic v2 models; money and rates as strings     |
| `services/analytics/src/fincore_analytics/errors.py`   | Stable analytics error codes and normalised JSON envelope |
| `services/analytics/src/fincore_analytics/settings.py` | Rules version and deterministic scoring settings          |
| `packages/shared/src/index.ts`                         | Shared comment describing the TS/Python money contract    |

## Frontend contract consumers

| File                                   | Purpose                                                         |
| -------------------------------------- | --------------------------------------------------------------- |
| `apps/web/lib/api-contracts.ts`        | UI view models and request types                                |
| `apps/web/lib/api-parse.ts`            | Runtime validation of unknown JSON into view models and `Money` |
| `apps/web/lib/api-client.ts`           | Typed calls to both APIs and error propagation                  |
| `apps/web/lib/api-errors.ts`           | `ApiClientError` with `code`, `status` and `requestId`          |
| `apps/web/lib/ids.ts`                  | Request id generation for browser-initiated calls               |
| `apps/web/lib/api-client.test.ts`      | Tests for money strings, BigInt parsing and typed failures      |
| `apps/web/components/ErrorSummary.tsx` | Shows a code/request id without leaking raw response bodies     |
