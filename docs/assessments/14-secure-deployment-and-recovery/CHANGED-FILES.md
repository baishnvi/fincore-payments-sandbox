# Files added by Assessment 14

| File                                 | Purpose                                       |
| ------------------------------------ | --------------------------------------------- |
| `docker-compose.prod.yml`            | Hardened runtime overlay                      |
| `scripts/backup.sh`                  | Verified pg_dump backup creator (executable)  |
| `scripts/restore.sh`                 | Guarded atomic pg_restore runner (executable) |
| `scripts/smoke.sh`                   | Health/readiness verification (executable)    |
| `deploy/README.md`                   | Deployment model and sequence                 |
| `deploy/production.env.example`      | Placeholder secret names                      |
| `deploy/tls-proxy.md`                | TLS policy                                    |
| `docs/runbooks/deployment.md`        | Deploy and rollback runbook                   |
| `docs/runbooks/backup-restore.md`    | Backup/restore runbook and drill              |
| `docs/runbooks/incident-response.md` | Incident containment runbook                  |
| `docs/runbooks/disaster-recovery.md` | DR decision tree and validation               |
| This folder                          | Six standard assessment evidence files        |

## Not added

No backup dump, `.env` file, certificate, cloud configuration or real credential is in the
repository. Validation used a temporary directory outside the workspace.
