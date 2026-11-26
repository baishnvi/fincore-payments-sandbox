# Practice changes · Assessment 04

## Exercise 1 · Add a permission

**Ask:** "Let a support agent confirm transactions too."

**Where:** `services/api/src/modules/identity/rbac.ts`, one line:

```ts
'transactions:confirm': ['support_agent', 'finance_admin', 'platform_admin'],
```

**Prove it:** log in as `support@fincore.test`, complete step-up, and confirm a pending transaction.
No other code changes, which is the point of a matrix.

## Exercise 2 · Shorten the access token lifetime

**Ask:** "Make access tokens expire in five minutes instead of fifteen."

**Where:** `.env` (and `.env.example`), `ACCESS_TOKEN_TTL_SECONDS=300`.

**Prove it:** the JWT `exp` claim changes and `/auth/me` rejects the old token after five minutes.
No code change is needed, which shows why the lifetime is configuration.

## Exercise 3 · Bind sessions to an IP address

**Ask:** "Reject a refresh token used from a different IP address."

**Where:** `sessions.repo.ts` (store `ip_address`, already present) and `refreshTokens` in
`identity.service.ts` (compare `input.ipAddress` with the stored one).

**Prove it:** a test that creates a session from `127.0.0.1` and refreshes from `10.0.0.1`,
expecting `SESSION_EXPIRED`.

## Exercise 4 · Add a new role

**Ask:** "Add a `compliance_officer` role that can read the ledger and disputes but nothing else."

**Where:** a new migration adding the enum value, then one line per permission in `rbac.ts`.

**Prove it:** a test that the new role gets exactly the two permissions and no others.

```

```
