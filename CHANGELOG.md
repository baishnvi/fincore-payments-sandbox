# Changelog

All notable changes to FinCore are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Dates are omitted while the project
is assembled assessment-by-assessment locally; there is no git history to derive them from.

## [Unreleased]

### Added

- Assessment 01: typed Next.js customer and operations screens with decimal-safe money inputs.
- Assessment 02: REST resources for accounts, beneficiaries, transfers, transactions, disputes,
  users, integrations and risk, with validation, RBAC and a stable error envelope.
- Assessment 06: FastAPI risk service with explainable rules and `/health`, `/ready` and
  `/risk/score` endpoints.
- Assessment 07: idempotent transfer engine with row locks, version marks, double-entry posting
  and a transactional outbox.
- Assessment 08: signed provider webhooks, settlement reconciliation and local notification
  delivery through a worker.
- Assessment 12: database-backed integration tests for ledger invariants, transfers, webhooks and
  failure paths.
- Assessment 13: typed API contracts shared by the browser client and the Express routes.
- Assessment 09 artifacts: four multi-stage container images, development and production
  compose files, and a container stack contract.
- Assessment 10 artifacts: change-process policy, PR/issue templates, CODEOWNERS and an honest
  note that no local git repository or remote exists by request.
- Assessment 11 artifacts: CI, security and release workflows, migration checksum verification
  and secret-scan policy.
- Assessment 14 artifacts: backup/restore scripts, deployment, backup/restore, incident response
  and disaster recovery runbooks.
- Assessment 15 artifacts: harmless local incident replay scripts and simulation evidence.

## [0.1.0-assessment-03] - Double-entry ledger database

### Added

- `db/migrations/0001_core_schema.sql`: accounts, transactions, ledger entries, holds,
  settlements, audit log, exact `NUMERIC` money domains and referential integrity.
- `db/migrations/0002_ledger_guards.sql`: append-only ledger/audit rows, deferred balance check,
  transaction status machine, balance and trial-balance views.
- Checksummed migration runner that refuses an edited applied migration.
- 22 database tests plus 13 exact-money tests; `ledger_invariant_violations` stays empty.

## [0.1.0-assessment-04] - Financial identity and authorization

### Added

- Argon2-style password handling, sessions, refresh-token rotation with replay detection, MFA
  step-up, RBAC permissions and identity HTTP routes.
- Stable error envelope and request IDs; tests for weak passwords, reuse and privilege checks.

## [0.1.0-assessment-05] - Python financial calculations

### Added

- `fincore_calc` package: Decimal-only money, fee, interest, amortization, allocation, conversion,
  rate and reconciliation helpers, with a Python test suite.

## Scope note

All fifteen assessments are implemented in this one local project. No git repository or remote was
created, by request, so the entries above describe the delivered code rather than commits.
