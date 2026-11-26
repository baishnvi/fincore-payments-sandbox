# 04 · Identity and access explained

## 1. The flow

```
POST /auth/login          email + password
       │
       ▼
  MFA challenge issued    (simulated code, dev-only in non-production)
       │
       ▼
POST /auth/mfa/verify     code
       │
       ▼
  access token (15 min) + refresh token (30 days, rotated)
       │
       ▼
  protected routes         Authorization: Bearer <access>
       │
       ▼
  sensitive action         POST /auth/step-up/start  (password + MFA again)
       │
       ▼
  step-up window (10 min)  required by requireStepUp middleware
```

## 2. Why each decision exists

### Passwords are scrypt hashes, and the database refuses anything else

`scrypt` is built into Node, memory-hard and needs no native dependency. The `password_hash`
column has a `CHECK` constraint that accepts only the `scrypt$N$r$p$salt$hash` format, so a
plaintext password cannot be stored even by a bug in application code. Verification uses
`timingSafeEqual`.

### Sessions are a family, not a single token

A refresh token is rotated on every use: the old row is revoked and a new one is inserted in the
same family. If a revoked token is presented again, the whole family is revoked. That is how
token theft is detected without a revocation list per token.

### Access tokens are short and stateless; sessions are stateful

The JWT carries only the user id, session id and role, and expires in fifteen minutes. The session
row is checked on every request, so logout and lockout take effect immediately rather than waiting
for the JWT to expire.

### MFA is simulated, and labelled as such

The code is six digits from the CSPRNG, stored as a keyed digest with a five-minute lifetime and
five attempts. In non-production environments the code is returned in the response as `devCode`
so the flow can be demonstrated without an email or SMS provider. Assessment 08 replaces this with
a real sandbox channel.

### RBAC is a matrix, not a chain of if statements

`rbac.ts` lists, for each permission, which roles may perform it. Everything not listed is denied,
including for a platform administrator. Adding a permission means adding one line to the matrix and
one test.

### Step-up authentication protects sensitive actions

A password and a fresh MFA code open a ten-minute window recorded on the session. `requireStepUp`
checks that window. Transaction confirmation requires it, which is the "transaction confirmation"
requirement.

### Audit rows are written in the same transaction as the action

`recordAudit` is called inside `withTransaction`, so an action and its audit record commit or
roll back together. The audit table is append-only.

## 3. The security guarantees a reviewer can verify

- Plaintext password insert: `INSERT ... VALUES ('x', 'plaintext', 'customer')` → `23514`.
- Token reuse: presenting a rotated refresh token revokes the family; the replacement dies too.
- Lockout: five wrong passwords lock the account for fifteen minutes.
- MFA brute force: five wrong codes invalidate the challenge.
- RBAC: a customer calling an operations endpoint gets `403 FORBIDDEN`.
- Request id: every response carries `x-request-id`, in the body on errors.

## 4. What is still simulated or missing

- MFA delivery is in-process; a real channel arrives in Assessment 08.
- There is no rate limiting on authentication endpoints; that is added in Assessments 11 and 14.
- There is no password change or recovery flow yet; those arrive with the customer profile work.
- Sessions are not bound to a device beyond the user agent string.
- HTTPS is local only; deployment security is Assessment 14.
