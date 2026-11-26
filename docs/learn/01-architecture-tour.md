# 01 · Architecture tour

This page explains how FinCore is put together so that any part of it can be found and explained
in a few seconds.

## The shape of the system

```
Browser
  │  Next.js App Router (apps/web)               presentation only
  ▼
Express API (services/api)                       business rules, authentication, RBAC
  │  ├─ PostgreSQL (system of record)             constraints, ledger, outbox
  │  ├─ FastAPI (services/analytics)              calculations and risk scoring
  │  └─ Worker (services/worker)                  outbox publisher, notifications
  ▼
Payment provider / notification sandbox          signed webhooks, local adapters
```

Two rules decide where code goes:

1. **One owner per fact.** A balance is owned by the ledger in PostgreSQL. The API reads it, the
   front end displays it, and analytics copies inputs only into disposable derived records.
2. **The database is the last line of defence.** If a rule protects money, it exists as a
   constraint or trigger even when the application also checks it.

## Layers inside the API

Each module under `services/api/src/modules/<module>/` follows the same small shape:

| File                  | Responsibility                | Must never do                        |
| --------------------- | ----------------------------- | ------------------------------------ |
| `<module>.routes.ts`  | HTTP shape, status codes      | contain business rules               |
| `<module>.schema.ts`  | input validation (Zod)        | trust the client                     |
| `<module>.service.ts` | business rules, orchestration | decide SQL strategy                  |
| `<module>.repo.ts`    | SQL and row mapping           | decide business policy               |
| `<module>.types.ts`   | types for this module         | hold runtime logic                   |
| `<module>.test.ts`    | tests for the module          | depend on another module's internals |

The ledger is deliberately database-first: its read model lives in `ledger.repo.ts`, while the money
rules live in SQL migrations.

## Map of the repository

```
db/migrations/0001_core_schema.sql    tables, domains, composite foreign keys
db/migrations/0002_ledger_guards.sql  immutability, balance check, state machine, views
db/migrations/0003_identity.sql       users, sessions, MFA challenges, confirmation columns
db/migrations/0004_api_domain.sql     beneficiaries, disputes, payments, webhooks, notifications
db/migrations/0005_transfer_engine.sql idempotency, outbox, versions, overdraft guard
db/migrations/0006_risk.sql           stored risk assessments
services/api/src/db/migrate.ts        checksummed, additive-only migration runner
services/api/src/modules/ledger/      balances, trial balance, invariants
services/api/src/modules/identity/    passwords, tokens, RBAC, sessions, MFA, step-up
services/api/src/modules/transfers/   locking, idempotency, posting, outbox
services/api/src/http/                Express app, middleware, health checks
apps/web/                             customer and operations screens, typed API client
services/worker/src/                  outbox and notification processing
packages/shared/src/money.ts          exact money arithmetic (TypeScript, BigInt)
services/analytics/src/fincore_calc/  exact calculations (Python, Decimal)
services/analytics/src/fincore_analytics/ FastAPI routes, schemas and risk rules
```

Applied migrations are immutable. Every schema change after the first three arrives as a new
numbered file; the runner refuses to continue if a checksum changes.

## What the pieces guarantee

- No unbalanced posting, no edited ledger row and no illegal transaction state can be committed.
- A customer wallet cannot go negative, even when active holds are counted.
- A retried transfer with the same key returns the original result and never posts twice.
- A notification cannot describe work that rolled back: its event is written in the same
  transaction as the posting.
- Money crosses HTTP boundaries only as decimal strings, and becomes BigInt or `Decimal` before any
  arithmetic.
- Every sensitive action writes an audit row in the same transaction as the action.

## Where to start reading

1. `docs/learn/03-ledger-explained.md` for the money rules.
2. `docs/learn/04-auth-explained.md` for identity and permissions.
3. `docs/learn/05-decimal-calculations.md` for precision.
4. `docs/learn/06-risk-analytics-explained.md` for the FastAPI layer.
5. `docs/learn/07-review-prep.md` for the live-review index.
