# Review questions · Assessment 14

**1. What does the production overlay change?**
Restart policies, resource limits, read-only app filesystems, `/tmp` tmpfs, dropped capabilities,
`no-new-privileges`, no published Postgres/Redis ports and secret placeholders.

**2. Why no database port in production?**
The database is reachable over the internal Compose network only. Publishing it would expose the
system of record to the host network.

**3. How are secrets supplied?**
Through the deployment environment / secret manager at container start. Nothing is baked into an
image or stored in the repository. The API rejects placeholder or short secrets at startup.

**4. Why is TLS not in the compose file?**
Certificate material must not live in the repository. A reverse proxy terminates TLS and forwards
to web/API on the internal network; the policy is in `deploy/tls-proxy.md`.

**5. What does `backup.sh` guarantee?**
A timestamped custom-format dump, no overwrite, no password in output, and `pg_restore --list`
verification before success.

**6. What safety gates does `restore.sh` have?**
Explicit `--confirm=RESTORE`, explicit target URL, placeholder check, production guard, readable
archive check, an empty-target-schema check, single transaction and post-restore checksum
verification. The empty-target rule was added after a scratch restore showed that
`pg_restore --clean` can create a view before its domain types on PostgreSQL 18.

**7. Why `--single-transaction` on restore?**
A failure rolls the whole restore back instead of leaving a half-restored financial database.

**8. What are RTO and RPO here?**
Fictional exercise targets of 30/60 minutes RTO and 15 minutes RPO. Nothing measures or guarantees
them in this local project.

**9. What does `smoke.sh` check?**
`GET /health` and `/ready` on the API (with the expected JSON status) and `GET /health` on
analytics. It retries connection errors before failing.

**10. How do you verify a restored database?**
Run `check-migrations.sh`, query `ledger_invariant_violations` (expect 0), check the trial balance
and run `smoke.sh`.

**11. What is the rollback for a bad release?**
Redeploy the previous image tag/manifests; for schema, add a compensating migration. Never restore
an old migration file over history.

**12. What was actually run locally?**
Compose config validation, shell syntax checks, a real backup into a temporary directory, a real
restore into a freshly created scratch database, the non-empty-target refusal, checksum
verification, and a passing smoke check against locally started processes. No cloud deploy,
container start or production restore was performed.
