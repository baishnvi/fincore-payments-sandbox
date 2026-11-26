# 07 · Review preparation

The live review has four parts. This page tracks how ready each part is.

1. Explain the architecture.
2. Trace one important journey from browser to database and back.
3. Answer questions, then make a small change on request.
4. Separate what is real from what is mocked or still missing.

All fifteen assessments are implemented as one codebase. Each has an evidence folder under
`docs/assessments/` with a demo script, review questions, practice changes and captured test output.

## Readiness by assessment

| Assessment                    | Explanation                                              | Demo                                                               | Practice change           |
| ----------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------- |
| 01 Customer frontend          | `docs/learn/01-frontend-explained.md`                    | `docs/assessments/01-financial-customer-frontend/DEMO.md`          | `.../PRACTICE-CHANGES.md` |
| 02 Financial REST APIs        | `docs/assessments/02-financial-rest-apis/`               | `docs/assessments/02-financial-rest-apis/DEMO.md`                  | `.../PRACTICE-CHANGES.md` |
| 03 Double-entry ledger        | `docs/learn/03-ledger-explained.md`                      | `docs/assessments/03-double-entry-ledger/DEMO.md`                  | `.../PRACTICE-CHANGES.md` |
| 04 Identity and access        | `docs/learn/04-auth-explained.md`                        | `docs/assessments/04-financial-identity-and-authorization/DEMO.md` | `.../PRACTICE-CHANGES.md` |
| 05 Decimal calculations       | `docs/learn/05-decimal-calculations.md`                  | `docs/assessments/05-python-financial-calculations/DEMO.md`        | `.../PRACTICE-CHANGES.md` |
| 06 FastAPI risk analytics     | `docs/learn/06-risk-analytics-explained.md`              | `docs/assessments/06-fastapi-risk-analytics/DEMO.md`               | `.../PRACTICE-CHANGES.md` |
| 07 Transfer engine            | `docs/assessments/07-transfer-consistency-engine/`       | `docs/assessments/07-transfer-consistency-engine/DEMO.md`          | `.../PRACTICE-CHANGES.md` |
| 08 Integrations               | `docs/assessments/08-payment-notification-integrations/` | `.../DEMO.md`                                                      | `.../PRACTICE-CHANGES.md` |
| 09 Containers                 | `deploy/README.md`                                       | `docs/assessments/09-containerized-financial-stack/DEMO.md`        | `.../PRACTICE-CHANGES.md` |
| 10 Change governance          | `docs/governance/change-process.md`                      | `docs/assessments/10-git-and-change-governance/DEMO.md`            | `.../PRACTICE-CHANGES.md` |
| 11 Secure CI/CD               | `.github/workflows/`                                     | `docs/assessments/11-secure-financial-cicd/DEMO.md`                | `.../PRACTICE-CHANGES.md` |
| 12 Ledger and payment testing | `docs/assessments/12-ledger-and-payment-testing/`        | `docs/assessments/12-ledger-and-payment-testing/DEMO.md`           | `.../PRACTICE-CHANGES.md` |
| 13 API contracts              | `docs/assessments/13-financial-api-contracts/`           | `docs/assessments/13-financial-api-contracts/DEMO.md`              | `.../PRACTICE-CHANGES.md` |
| 14 Deployment and recovery    | `docs/runbooks/`                                         | `docs/assessments/14-secure-deployment-and-recovery/DEMO.md`       | `.../PRACTICE-CHANGES.md` |
| 15 Incident simulation        | `docs/runbooks/incident-response.md`                     | `docs/assessments/15-financial-incident-simulation/DEMO.md`        | `.../PRACTICE-CHANGES.md` |

## The 60-second architecture answer

"FinCore is one product with four runnable parts. PostgreSQL is the system of record and enforces
the money rules: exact decimal amounts, immutable ledger entries, a balanced posting per
transaction, legal state transitions, and a deferred guard against overdrawn wallets. The Express
API owns authentication, RBAC and business rules, and reaches the database through typed
repositories. A Python/FastAPI service performs exact calculations and explainable rule-based risk
scoring. A Next.js app renders customer and staff screens. A small Node worker drains a
transactional outbox and delivers notifications. Money is BigInt in TypeScript, `Decimal` in Python
and `NUMERIC(20,4)` in PostgreSQL - never a JavaScript `number`."

## Trace one journey end to end

1. The browser submits a transfer with a canonical decimal string and a client-generated
   idempotency key (`apps/web/components/TransferForm.tsx`).
2. Next.js calls `POST /v1/transfers` with a Bearer access token (`apps/web/lib/api-client.ts`).
3. The API verifies the token and session, checks the `transfers:create` permission, and validates
   the body with Zod (`services/api/src/http/`).
4. The transfer service opens one transaction, claims the idempotency key, locks both wallets and
   reads available balances from `account_available_balances`.
5. It writes the two ledger lines, bumps the optimistic-concurrency versions, inserts an outbox
   event and an audit row, and commits. On commit the deferred balance and balance-check triggers
   run.
6. The worker claims the outbox row with `FOR UPDATE SKIP LOCKED`, queues a notification in the same
   transaction, then delivers it through a local adapter and records the provider message id.
7. The API returns `{ data, requestId }`; the browser turns the decimal string back into BigInt
   money before rendering a receipt.

The same trace for a risk decision replaces step 4 with a call to the FastAPI `/risk/score`
endpoint; the API persists the returned score and reasons in `risk_assessments`.

## The change-on-request drill

Any request should be handled the same way:

1. Say which layer owns the rule.
2. Add a **new** migration if the database rule changes (never edit an applied one).
3. Add a test that fails before the change.
4. Run `make check`.
5. Show the diff and the passing test.

Prepared exercises are in every assessment's `PRACTICE-CHANGES.md` file.

## Honest limitations to state before being asked

- No git history, by request. Assessment 10 documents the intended governance and the local
  exception; no remote or commit is claimed.
- Provider payments, webhooks, notifications and settlements use local sandbox adapters. There are
  no real provider credentials and no real email or SMS delivery.
- Risk scoring is deterministic rules, not machine learning. There is no external model.
- Images and the full compose stack may not have been built in this environment; where a step was
  not run, the evidence says so instead of claiming a green result.
- The front end and API run against separate dev URLs; the demo uses plain HTTP on localhost.
- The worker uses Redis only for optional leader election. Correctness comes from PostgreSQL row
  locks, so it also runs without Redis.
