# Assessment 11 · Secure financial CI/CD

**Objective (from the brief).** Automate lint, typecheck, migration integrity, tests and builds on
every change, audit dependencies, scan for secrets, and build release images without publishing
them unless a registry secret is configured.

## What was built

| Workflow / script                | Gate                                                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `.github/workflows/ci.yml`       | Frozen pnpm install, `pnpm lint`, `pnpm typecheck`, create DB, migrate, checksum check, Node tests, Python tests, build checks |
| `.github/workflows/security.yml` | `pnpm audit --audit-level=high`, optional `pip-audit`, migration checksums, gitleaks policy gate                               |
| `.github/workflows/release.yml`  | Container builds on `v*` tags; push only when `REGISTRY_URL` + token secrets exist                                             |
| `scripts/check-migrations.sh`    | Compares `schema_migrations` SHA-256 values with `db/migrations/*.sql`; exits non-zero on mismatch                             |

## Security decisions

- **No credentials in the repository.** CI uses explicit `ci_placeholder` Postgres credentials and
  clearly named `ci_only_*` secrets (at least 32 characters) so the API's config validation passes.
  These are not production secrets.
- **Frozen lockfile.** `pnpm install --frozen-lockfile` prevents an unreviewed dependency change
  from entering CI.
- **Migration integrity as a gate.** After applying migrations, `check-migrations.sh` verifies that
  no applied file changed. A deliberate tamper test in `TEST-REPORT.txt` exits 1.
- **Secret scanning policy.** Gitleaks runs with `fetch-depth: 0` and an optional license secret.
  Because there is no local git repository or remote, this is a declared policy, not a local run.
- **Python audit is best effort.** `pip-audit` is installed into the analytics venv and skipped with
  a visible warning if unavailable; there is no Python lockfile yet.
- **Release without accidental push.** `push` and the registry tag prefix are both conditioned on
  `env.REGISTRY`; without secrets, images are built with local tags only.

## Acceptance-criteria mapping

| Criterion                       | Evidence                                                          |
| ------------------------------- | ----------------------------------------------------------------- |
| Automated quality gate          | `ci.yml` steps and PR checklist                                   |
| Dependency vulnerability checks | `security.yml` pnpm/pip-audit jobs                                |
| Migration history protected     | `check-migrations.sh` with real passing and tamper-failing output |
| Secret scanning                 | `security.yml` gitleaks job + documented policy                   |
| Safe release builds             | `release.yml` conditional registry login/push                     |
| Honest evidence                 | `TEST-REPORT.txt` separates local runs from CI-only steps         |

## Known limitations (honest list)

- GitHub Actions have **not run**: there is no remote repository. YAML was parsed locally with
  PyYAML and compose config was validated with Docker CLI.
- `pnpm audit`, `pip-audit` and gitleaks were not executed locally as CI jobs; their policy and
  exact commands are in `security.yml`.
- No real registry, token, secret manager or cloud deploy exists.
- The migration tamper test used a **temporary copy** of `db/migrations`; no repository file was
  modified.
