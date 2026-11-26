# Assessment 14 · Secure deployment and recovery

**Objective (from the brief).** Deploy securely with hardened runtime settings, protect secrets,
back up and restore the system of record, and prove recovery with clear runbooks and targets.

## What was built

| Artifact                             | Purpose                                                                                  |
| ------------------------------------ | ---------------------------------------------------------------------------------------- |
| `docker-compose.prod.yml`            | Restart policies, limits, `read_only` app filesystems, dropped capabilities, no DB ports |
| `deploy/production.env.example`      | Names of secrets a secret manager must supply (placeholder values only)                  |
| `deploy/tls-proxy.md`                | TLS termination and port-exposure policy                                                 |
| `scripts/backup.sh`                  | Timestamped `pg_dump` custom-format backup with verification and no overwrites           |
| `scripts/restore.sh`                 | Atomic restore with explicit confirmation, explicit target and production guard          |
| `scripts/smoke.sh`                   | Post-deploy checks for API `/health`, `/ready` and analytics `/health`                   |
| `docs/runbooks/deployment.md`        | Deployment, verification and rollback commands                                           |
| `docs/runbooks/backup-restore.md`    | Backup schedule, restore drill and verification                                          |
| `docs/runbooks/disaster-recovery.md` | Decision tree, RTO/RPO targets and recovery checklist                                    |
| `docs/runbooks/incident-response.md` | Containment and evidence preservation                                                    |

## Recovery targets (fictional, for exercise decisions only)

| Metric                      | Target                    |
| --------------------------- | ------------------------- |
| RTO - API stack             | 30 minutes                |
| RTO - full database restore | 60 minutes                |
| RPO                         | 15 minutes                |
| Backup retention            | 7 daily + 4 weekly copies |
| Restore drill               | Monthly, 20 minutes       |

These are explicitly fictional: no measurement, SLA, standby cluster or off-site storage exists.

## Security decisions

- **App containers are read-only** in the overlay, with a small `tmpfs` for scratch files.
- **Capabilities are dropped** and `no-new-privileges` is set for all application services.
- **Database and Redis are not published** in the overlay; only a TLS proxy should be public.
- **Secrets are injected at runtime** from the environment/secret manager. `CHANGE_ME_*` values and
  short JWT/MFA secrets are refused by the API at startup.
- **Restore is deliberately awkward.** It requires `--confirm=RESTORE`, an explicit target URL, and
  `--allow-production` for production-looking targets. Restore runs in one transaction.
- **Verification is mandatory.** `pg_restore --list` validates a dump; checksums and the ledger
  invariant view validate a restored database.

## Acceptance-criteria mapping

| Criterion                          | Evidence                                                           |
| ---------------------------------- | ------------------------------------------------------------------ |
| Hardened deployment configuration  | `docker-compose.prod.yml`, `deploy/`                               |
| Backup and restore tooling         | `scripts/backup.sh`, `scripts/restore.sh` with real local output   |
| Recovery documentation and targets | Four runbooks and this README                                      |
| Post-deploy verification           | `scripts/smoke.sh`, `check-migrations.sh`                          |
| Honest simulation                  | No cloud, no real secrets; `TEST-REPORT.txt` records skipped steps |

## Known limitations (honest list)

- No real cloud deploy, TLS certificate, secret manager, off-site backup, WAL archiving or PITR.
- A real backup was created **in a temporary directory outside the repository** during validation,
  then restored into a freshly created scratch database and dropped. No production database was
  replaced.
- `docker compose up` was not performed because the Docker daemon was not running; a passing smoke
  run against locally started API and analytics processes is recorded in `TEST-REPORT.txt`.
- Cloud deployment, TLS certificates and real secret managers remain untested by design.
