# Files added by Assessment 11

| File                             | Purpose                                                    |
| -------------------------------- | ---------------------------------------------------------- |
| `.github/workflows/ci.yml`       | Quality gate: lint, typecheck, migrations, tests, builds   |
| `.github/workflows/security.yml` | Dependency audits, migration integrity, secret-scan policy |
| `.github/workflows/release.yml`  | Tag-triggered image builds with conditional registry push  |
| `scripts/check-migrations.sh`    | SHA-256 migration checksum verifier (executable)           |
| `docs/runbooks/deployment.md`    | Where CI artifacts are deployed and how to roll back       |
| This folder                      | Six standard assessment evidence files                     |

## Files not changed

Root-owned scaffolding, application source, database migrations and the lockfile were left alone.
CI reads them; it does not modify them.
