# Files owned by Assessment 08

This evidence pass added only the five files in this folder. The implementation files below are the
integration boundary in the repository; they are listed to show the assessment scope. No application
source, test, `.env`, root `README.md`, `Makefile` or shared assessment index was changed by this
documentation pass.

## API integration module

| File                                                            | Purpose                                                                     |
| --------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `services/api/src/modules/integrations/integrations.routes.ts`  | Routes, permissions and status codes for all integration endpoints          |
| `services/api/src/modules/integrations/integrations.schema.ts`  | Zod contracts for payments, webhooks, notifications, settlements            |
| `services/api/src/modules/integrations/integrations.service.ts` | HMAC verification, payment initiation, webhook status effects, audit        |
| `services/api/src/modules/integrations/integrations.repo.ts`    | Payment/webhook/notification SQL and terminal-status guard                  |
| `services/api/src/modules/integrations/settlements.repo.ts`     | Settlement insert/list and reconciliation query + run record                |
| `services/api/src/http/app.ts`                                  | `verify` capture of exact raw JSON bytes for signature checking             |
| `services/api/src/config/env.ts`                                | Loads `PROVIDER_WEBHOOK_SECRET`, `ANALYTICS_BASE_URL`, optional `REDIS_URL` |
| `services/api/src/lib/outbox.ts`                                | Transactional event insertion shared with transfers                         |
| `services/api/src/modules/audit/audit.repo.ts`                  | `payments.initiated`, `settlements.recorded` audit rows                     |

## Worker

| File                                   | Purpose                                                           |
| -------------------------------------- | ----------------------------------------------------------------- |
| `services/worker/src/outbox.ts`        | Publishes events, queues notifications, retry backoff             |
| `services/worker/src/notifications.ts` | Local delivery adapter and attempt accounting                     |
| `services/worker/src/leader.ts`        | Optional Redis leader election; DB-only coordination remains safe |
| `services/worker/src/index.ts`         | One-cycle `runOnce()` plus the long-running loop                  |
| `services/worker/src/config.ts`        | Batch size, max attempts, poll interval, optional Redis URL       |
| `services/worker/src/logger.ts`        | Structured JSON logs for failures                                 |

## Data and tests

| File                                     | Purpose                                                       |
| ---------------------------------------- | ------------------------------------------------------------- |
| `db/migrations/0004_api_domain.sql`      | Provider payments, webhook events, settlements, notifications |
| `db/migrations/0005_transfer_engine.sql` | Outbox events consumed by the worker                          |
| `db/seeds/dev_seed.sql`                  | Synthetic captured payments, matched settlements              |
| `services/api/test/integrations.test.ts` | Payment, HMAC, dedupe, notification and reconciliation tests  |
| `services/worker/test/worker.test.ts`    | Outbox → notification, batch limits and retry tests           |
| `services/worker/test/global-setup.ts`   | Test database guard and migration setup for the worker        |
