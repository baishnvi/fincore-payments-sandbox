# Assessment 04 · Financial identity and authorization

**Objective (from the brief).** Implement secure sessions, MFA simulation, role-based operations
access, transaction confirmation, sensitive-action authentication, and audit trails. Never store
plaintext credentials.

## What was built

A complete identity layer on top of the ledger schema from Assessment 03.

| Area            | Implementation                                                                                  |
| --------------- | ----------------------------------------------------------------------------------------------- |
| Users and roles | `users` table with a `user_role` enum for all five roles; customer role must link to a customer |
| Passwords       | scrypt hashing; the `password_hash` column rejects anything that is not a scrypt hash           |
| Sessions        | `sessions` table with refresh-token rotation and family-level revocation on reuse               |
| MFA             | `mfa_challenges` table, six-digit CSPRNG codes, keyed digest, five attempts, five minutes       |
| Step-up         | `step_up_expires_at` on the session, set after password plus MFA                                |
| Confirmation    | `confirmed_at` / `confirmed_by` on `transactions`, set only after step-up                       |
| Audit           | every auth and confirmation event written to `audit_log` in the same transaction                |
| HTTP            | Express app with request ids, JSON body parsing, Zod validation, central error handler          |
| Access control  | permission matrix in `rbac.ts`, enforced by `requirePermission` middleware                      |

## Endpoints

| Method | Path                        | Access                           |
| ------ | --------------------------- | -------------------------------- |
| POST   | `/auth/login`               | public                           |
| POST   | `/auth/mfa/verify`          | public                           |
| POST   | `/auth/refresh`             | public                           |
| POST   | `/auth/logout`              | authenticated                    |
| GET    | `/auth/me`                  | authenticated                    |
| POST   | `/auth/step-up/start`       | authenticated                    |
| POST   | `/auth/step-up/verify`      | authenticated                    |
| POST   | `/transactions/:id/confirm` | `transactions:confirm` + step-up |
| GET    | `/ops/ledger-summary`       | `ledger:read`                    |
| GET    | `/health`, `/ready`         | public                           |

## Acceptance-criteria mapping

| Criterion                          | Evidence                                                                   |
| ---------------------------------- | -------------------------------------------------------------------------- |
| Run from documented setup          | `README.md` quick start; `make db-migrate && make db-seed`                 |
| Behaviour enforced by the backend  | Rules live in SQL constraints and in middleware; the UI does not exist yet |
| Automated tests pass               | `TEST-REPORT.txt`: 50 API tests plus 13 shared tests                       |
| Invalid input and failures handled | Zod validation, typed `AppError` codes, no stack traces in responses       |
| Learner can explain and modify     | `REVIEW-QA.md`, `PRACTICE-CHANGES.md`, `DEMO.md`                           |

## Demo users

All use the password `DemoPass!234`:

| Email                   | Role                   |
| ----------------------- | ---------------------- |
| `customer@fincore.test` | customer               |
| `support@fincore.test`  | support agent          |
| `ops@fincore.test`      | operations analyst     |
| `finance@fincore.test`  | finance administrator  |
| `admin@fincore.test`    | platform administrator |

## Known limitations (honest list)

- MFA delivery is simulated; a real channel arrives in Assessment 08.
- No rate limiting on authentication endpoints yet.
- No password change or recovery flow yet.
- Sessions are not bound to a device beyond the user agent string.
- HTTPS is local only; deployment security is Assessment 14.
- `git` history is not being created, which affects Assessment 10 evidence only.
