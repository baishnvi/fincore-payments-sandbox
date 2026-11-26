# Files owned by Assessment 07

This evidence pass added only the five files in this folder. The implementation files below are the
ones that make up the transfer engine in the repository; they are listed as the assessment boundary.
No application source, test, `.env`, root `README.md`, `Makefile` or shared assessment index was
changed by this documentation pass.

## Database

| File                                     | Purpose                                                                                              |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `db/migrations/0005_transfer_engine.sql` | Idempotency keys, outbox, `accounts.version`, `account_available_balances`, deferred overdraft guard |

Migration `0005` only adds new objects. Applied migrations are immutable; the checksum runner is
`services/api/src/db/migrate.ts`. The next free number is `0007_*.sql`.

## Transfer module

| File                                                      | Purpose                                                            |
| --------------------------------------------------------- | ------------------------------------------------------------------ |
| `services/api/src/modules/transfers/transfers.routes.ts`  | `POST /transfers` with auth, permission and body validation        |
| `services/api/src/modules/transfers/transfers.schema.ts`  | Zod request contract                                               |
| `services/api/src/modules/transfers/transfers.service.ts` | Orchestration, hashing, replay, target resolution, error decisions |
| `services/api/src/modules/transfers/transfers.repo.ts`    | Row locks, idempotency claims, posting helpers, version bumps      |

## Supporting code

| File                                                           | Purpose                                                |
| -------------------------------------------------------------- | ------------------------------------------------------ |
| `services/api/src/lib/outbox.ts`                               | Enqueue an event on the caller's transaction           |
| `services/api/src/lib/db.ts`                                   | `withTransaction()` used by the write path             |
| `services/api/src/lib/money-db.ts`                             | Decimal string ↔ BigInt conversion                     |
| `packages/shared/src/money.ts`                                 | Exact money arithmetic and comparison                  |
| `services/api/src/modules/beneficiaries/beneficiaries.repo.ts` | Scoped beneficiary lookup for external payouts         |
| `services/api/src/modules/accounts/accounts.repo.ts`           | Wallet read model using `account_available_balances`   |
| `services/api/src/modules/audit/audit.repo.ts`                 | Append-only `transfers.created` audit row              |
| `services/api/src/modules/ledger/ledger.repo.ts`               | Balance/invariant read models used to verify a posting |

## Tests and downstream consumers

| File                                                    | Purpose                                                      |
| ------------------------------------------------------- | ------------------------------------------------------------ |
| `services/api/src/modules/ledger/ledger.schema.test.ts` | Database-level money, balance and immutability tests         |
| `services/worker/src/outbox.ts`                         | Publishes the `transfer.posted` event created by this engine |
| `services/worker/test/worker.test.ts`                   | Proves outbox → notification and retry behaviour             |
