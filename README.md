# FinCore

FinCore is a simulated digital wallet and payments platform. Customers open wallets, add
beneficiaries, move money between accounts, review statements and raise disputes. Operations staff
investigate activity and reconcile what the payment provider reports. No real money, credentials or
personal data are involved anywhere in the system.

It is built for the Tayana Academy technical assessment programme as one pnpm monorepo: a Next.js
front end, an Express API, a Python service for calculations and risk scoring, a background worker,
and PostgreSQL as the system of record. All fifteen assessments are milestones of this single
codebase; each has an evidence folder under `docs/assessments/`.

## Stack

| Layer     | Tools                                                |
| --------- | ---------------------------------------------------- |
| Front end | React, Next.js App Router, TypeScript, Tailwind CSS  |
| API       | Node.js, Express, PostgreSQL, Zod, jose              |
| Services  | Python 3, FastAPI, Pydantic                          |
| Worker    | Node.js, PostgreSQL row locks, optional Redis leader |
| Testing   | Vitest, Supertest, Testing Library, pytest           |
| Tooling   | pnpm, ESLint, Prettier, Docker, GitHub Actions       |

## What works today

- Versioned SQL migrations with checksums, so applied history cannot be edited.
- A double-entry schema with exact decimal money, immutable ledger entries, balanced postings and
  legal transaction states enforced by PostgreSQL.
- Read models for balances, trial balance, statements and the ledger-invariant check.
- Identity: scrypt passwords, rotating refresh tokens with reuse detection, simulated MFA, RBAC,
  step-up authentication and transaction confirmation.
- REST APIs for accounts, beneficiaries, transfers, transactions, disputes, users, integrations and
  risk, with request ids, validation, typed errors and an error envelope.
- A transfer engine with idempotency keys, wallet locking, available-balance checks, version marks,
  double-entry posting and a transactional outbox.
- Sandbox provider payments, signed webhooks, settlement reconciliation and local notification
  delivery.
- A Python `Decimal` calculation package and a FastAPI service with deterministic, explainable risk
  scoring.
- A Next.js customer and operations front end that parses all money as decimal strings.
- Container and compose definitions, CI/security/release workflows, runbooks and incident scripts.

## Quick start on Windows

You need:

- Node.js 22 or newer and pnpm 11 (already installed on this machine)
- Python 3.11 or newer (the `python` command must work)
- Docker Desktop, started, with the Compose plugin

PostgreSQL and Redis run in Docker; the API, web app, analytics service and worker run locally.
Nothing needs `make`, `bash`, a system PostgreSQL install, or a Unix shell.

Open PowerShell in this folder and run:

```powershell
pnpm setup
pnpm start
```

`pnpm setup` is safe to re-run. It creates `.env` only if it is missing, installs Node and Python
dependencies, starts the PostgreSQL and Redis containers on ports 5433 and 6380, applies all
migrations and loads the synthetic demo data. `pnpm start` starts every service, waits until each
health endpoint answers, then keeps them running until you press Ctrl+C.

Ports 3100 (web), 4100 (API) and 8100 (analytics) are used instead of 3000/4000/8000 because those
are often occupied by other local projects or Docker port relays. They are set in `.env` and in
`apps/web/package.json`; change them together if you need different ones.

The Unix `make` commands still work unchanged in WSL or macOS/Linux, but they are not required on
Windows.

## Run the application

From the repository root, one command is enough:

```powershell
pnpm start
```

If you prefer separate terminals, run these after `pnpm setup`:

```powershell
pnpm dev:api        # http://127.0.0.1:4100
pnpm dev:analytics  # http://127.0.0.1:8100
pnpm dev:web        # http://127.0.0.1:3100
pnpm dev:worker     # one outbox/notification cycle
```

Expected:

- `http://127.0.0.1:4100/health` returns `{"status":"ok"}`
- `http://127.0.0.1:4100/ready` returns `{"status":"ready"}`
- `http://127.0.0.1:8100/health` returns the analytics health response
- `http://127.0.0.1:3100` opens the FinCore interface

To reset the demo database at any time:

```powershell
pnpm db:demo
```

## Demo logins

Use any of these users with password `DemoPass!234`:

- `customer@fincore.test`
- `support@fincore.test`
- `ops@fincore.test`
- `finance@fincore.test`
- `admin@fincore.test`

The browser now implements the full flow: enter credentials, read the simulated MFA code shown on
the second step, verify it, and the session is stored for subsequent authenticated API calls. The
code is only returned outside production, so no phone or email provider is needed.

## Common commands

| Command             | What it does                               |
| ------------------- | ------------------------------------------ |
| `pnpm setup`        | Windows-friendly one-time setup            |
| `pnpm start`        | start and health-check the whole stack     |
| `make env`          | create `.env` with random local secrets    |
| `make check`        | lint, typecheck and every test suite       |
| `make test-api`     | API and PostgreSQL integration tests       |
| `make test-web`     | front-end component tests                  |
| `make test-worker`  | worker tests                               |
| `make test-python`  | Python calculation and FastAPI tests       |
| `make typecheck`    | TypeScript typecheck for all packages      |
| `make lint`         | ESLint                                     |
| `make format`       | Prettier                                   |
| `make web-build`    | production Next.js build                   |
| `make worker-run`   | compile and run the worker once            |
| `make smoke`        | check API and analytics health endpoints   |
| `make demo`         | drop, rebuild and reseed the demo database |
| `make compose-up`   | build and start the Docker stack           |
| `make compose-down` | stop the Docker stack                      |

On Windows, use the `pnpm setup` and `pnpm start` wrappers above instead of `make`. Docker Desktop
must be running before they start; the wrappers check the daemon and report a clear error if it is
not available. The `make` targets remain for Unix-like environments.

## Repository layout

```
apps/web/             Next.js front end and component tests
services/api/         Express API, domain modules and migration runner
services/analytics/   Python calculations and FastAPI risk scoring
services/worker/      Transactional outbox publisher and notification worker
packages/shared/      Money and shared contracts
db/migrations/        Versioned schema, additive only
db/seeds/             Synthetic demo data
deploy/               Compose overlay and deployment notes
scripts/              Migration check, backup/restore, smoke and incident scripts
docs/learn/           How the system works
docs/assessments/     Demos, review questions and test evidence, one folder per assessment
docs/runbooks/        Deployment, backup, incident and recovery runbooks
```

## How money is handled

Amounts are never JavaScript numbers. PostgreSQL stores them as `NUMERIC` with at most four decimal
places, TypeScript holds whole units of 1/10,000 as `BigInt`
(`packages/shared/src/money.ts`), and Python uses `Decimal` with the same four-place quantum. A
value with five decimal places is rejected rather than rounded, because rounding would hide a bug
that appears later during reconciliation.

## Where the rules live

Rules that protect money are enforced by PostgreSQL, not only by application code: the balance
check is a deferred constraint trigger, ledger rows and audit rows are append-only, mistakes are
corrected with reversing entries, and currency agreement is enforced with composite foreign keys.
The transfer engine adds a deferred overdraft guard and reads spendable money from a view that
subtracts active holds.

`docs/learn/03-ledger-explained.md` walks through the reasoning with worked numbers, and
`docs/learn/07-review-prep.md` is the index for live-review preparation.

## Try the product

After starting all four processes:

1. Open `http://127.0.0.1:3100`.
2. Log in as `customer@fincore.test` with password `DemoPass!234`.
3. The second step shows the simulated MFA code; enter it and verify.
4. Open Accounts and Transactions to see live data from the API.
5. Use Transfers to move money between the two demo wallets or to a saved beneficiary.
6. Open Disputes to raise a case against one of your own transactions.
7. Open Risk to see the seeded, explained score for the demo customer.
8. Sign out and sign in as `admin@fincore.test` to inspect the other roles.

## Troubleshooting

- **`JWT_SECRET must be at least 32 characters`**: run `make env`, or replace the placeholder
  manually with `openssl rand -hex 32`.
- **Database connection refused or role does not exist**: check `DATABASE_URL` and
  `TEST_DATABASE_URL` in `.env`. They must use a PostgreSQL role that can create databases.
- **`make env` says `.env` already exists**: it will not overwrite secrets. Remove `.env` first
  if you want a fresh file.
- **Docker commands fail**: Docker is optional for local development. Use the four-terminal
  run instructions above instead.
- **Analytics shows `GET /v1/models 404`**: this is a harmless probe from an external client. The
  service is still healthy if `/health` returns `200 OK`.
- **Tests changed the database**: `TEST_DATABASE_URL` points at `fincore_test`, which tests drop
  and recreate. Never point it at a database you care about.

## Documentation

- `docs/learn/` explains the architecture, the ledger, authentication, money, risk and review prep.
- `docs/assessments/` holds the demo script, review questions, practice changes and real test output
  for all fifteen assessments.
- `docs/governance/` and `docs/runbooks/` describe the intended change process and operations.

## Data and honesty

Every customer, balance, reference and provider in this repository is fictional. Demo data lives in
`db/seeds/dev_seed.sql` and can be regenerated with `make demo`. There is deliberately no git
repository in this local project, by request; Assessment 10 says so plainly instead of inventing a
history. Steps that could not be executed in this environment (for example image builds without a
running Docker daemon) are marked as not run in the relevant evidence.
