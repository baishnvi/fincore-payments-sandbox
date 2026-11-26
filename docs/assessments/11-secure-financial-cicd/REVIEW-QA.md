# Review questions · Assessment 11

**1. What does CI run on every push and PR?**
Frozen pnpm install, lint, typecheck, database creation and migration, checksum verification, Node
tests, Python tests and build checks.

**2. Why a Postgres service container?**
The ledger tests are database tests. CI needs a real PostgreSQL 16 instance, not a mock.

**3. Are CI credentials real?**
No. They are `ci_placeholder` and `ci_only_*` values used only on ephemeral runners.

**4. What does `check-migrations.sh` compare?**
The SHA-256 stored in `schema_migrations` for each applied version with the hash of
`db/migrations/<version>.sql`. A mismatch or deleted file exits 1; unapplied files are informational.

**5. Why does the script accept TEST_DATABASE_URL?**
So CI can verify an isolated test database without overwriting the development URL.

**6. What does `pnpm audit --audit-level=high` do?**
Fails the job when a high or critical advisory affects the dependency graph. Medium/low advisories
are tracked separately.

**7. Why is pip-audit optional?**
There is no Python lockfile yet and the tool may be unavailable on some runners. The workflow emits
a visible warning rather than silently passing.

**8. How are secrets found?**
`gitleaks/gitleaks-action@v2` scans the full history (`fetch-depth: 0`) using an optional license
secret. It is a policy gate; no local history exists to scan today.

**9. What happens on a `v*` tag?**
Four images are built. They are pushed only if `REGISTRY_URL` and `REGISTRY_TOKEN` are configured;
otherwise they stay on the runner with local tags.

**10. Why not push images from every PR?**
Supply-chain risk and unnecessary registry noise. Build on PRs, publish only from controlled tags.

**11. Did any of this run on GitHub?**
No. There is no remote. Local validation was YAML parsing, compose config and the checksum script.

**12. What is the most important gate for financial correctness?**
The database-backed tests plus migration checksum verification: they prevent both logic regressions
and silent rewrites of financial history.
