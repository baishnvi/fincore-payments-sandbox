# Review questions · Assessment 04

**1. Why scrypt and not bcrypt or Argon2?**
scrypt is built into Node, memory-hard and needs no native dependency, which keeps the build
portable. The cost parameters are stored with the hash, so they can be raised later without
invalidating old passwords.

**2. How do you know a password is never stored in plaintext?**
The `password_hash` column has a `CHECK` constraint that accepts only the `scrypt$...` format.
Inserting `'plaintext'` fails with `23514`. The application also hashes before insert, but the
database is the guarantee.

**3. Why rotate refresh tokens?**
A stolen refresh token can be used silently. Rotation means a second use of the same token is
detectable: the old row is already revoked, so the whole family is revoked and the legitimate user
is forced to sign in again.

**4. Why is the access token only fifteen minutes?**
Short access tokens limit the window of a stolen token, while the stateful session row means
logout and lockout take effect immediately instead of waiting for expiry.

**5. How does RBAC work?**
`rbac.ts` maps each permission to the roles that may perform it. `can(role, permission)` is a
single lookup. Adding a permission is one line plus one test, and anything not listed is denied.

**6. What is step-up authentication and where is it used?**
A password plus a fresh MFA code opens a ten-minute window recorded on the session. The
`/transactions/:id/confirm` endpoint requires it. The check is a middleware, so any new sensitive
route gets the same protection by adding one line.

**7. How is the audit trail kept honest?**
`recordAudit` is called inside `withTransaction`, so the action and its audit row commit or roll
back together. The audit table is append-only, enforced by the trigger from Assessment 03.

**8. How would you add a new role?**
Add it to the `user_role` enum in a new migration, add it to the matrix in `rbac.ts`, and add
tests. No existing role's permissions change unless a line is added.

**9. What is still simulated?**
MFA delivery is in-process; the code is returned in non-production responses as `devCode`. A real
email or SMS channel arrives in Assessment 08, replacing only the delivery function.

**10. What happens if the JWT signing secret leaks?**
Rotate the secret: every existing access token becomes invalid and users sign in again. Refresh
tokens are unaffected because they are opaque and stored as hashes, but rotating the secret is
still the correct response.

**11. What stops a lockout from being extended forever?**
The failed-attempt update leaves an active `locked_until` alone and starts a fresh window when a
lock expires. `requireAuth` also checks `locked_until`, so a token issued before the lock stops
working until the lock expires.
