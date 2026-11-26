# Files added or changed by Assessment 04

## Database

| File                              | Purpose                                                           |
| --------------------------------- | ----------------------------------------------------------------- |
| `db/migrations/0003_identity.sql` | Users, sessions, MFA challenges, transaction confirmation columns |

## Application

| File                                                | Purpose                                                        |
| --------------------------------------------------- | -------------------------------------------------------------- |
| `services/api/src/config/env.ts`                    | JWT and MFA secrets, token lifetimes, port                     |
| `services/api/src/http/app.ts`                      | Express application, routes, health endpoints                  |
| `services/api/src/http/context.ts`                  | Request id and authenticated identity on the request           |
| `services/api/src/server.ts`                        | Process entry point and graceful shutdown                      |
| `services/api/src/http/middleware/authenticate.ts`  | `requireAuth`, `requirePermission`, `requireStepUp`            |
| `services/api/src/http/middleware/error-handler.ts` | Central error handling, no stack traces                        |
| `services/api/src/http/middleware/request-id.ts`    | Request id propagation                                         |
| `services/api/src/http/middleware/validate.ts`      | Zod body and params validation                                 |
| `services/api/src/lib/errors.ts`                    | `AppError` and error codes                                     |
| `services/api/src/modules/identity/*`               | Password hashing, tokens, RBAC, repos, service, routes, schema |
| `services/api/src/modules/transactions/*`           | Transaction lookup and confirmation                            |
| `services/api/src/modules/ops/*`                    | Operations read endpoint                                       |
| `services/api/src/modules/audit/audit.repo.ts`      | Append-only audit writes                                       |
| `services/api/src/db/seed-users.ts`                 | Synthetic demo users                                           |
| `services/api/src/db/seed.ts`                       | Runs SQL seeds then demo users                                 |

## Tests

| File                                                 | Purpose                       |
| ---------------------------------------------------- | ----------------------------- |
| `services/api/src/modules/identity/identity.test.ts` | 22 HTTP integration tests     |
| `services/api/src/modules/identity/password.test.ts` | 6 password-hashing unit tests |

## Project scaffolding

`.env.example`, `README.md` (unchanged structure).
