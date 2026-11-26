# Files added by Assessment 15

| File                                    | Purpose                                              |
| --------------------------------------- | ---------------------------------------------------- |
| `scripts/incident/replay-refresh.sh`    | Refresh-token replay simulation (executable)         |
| `scripts/incident/lockout.sh`           | Failed-login/lockout simulation (executable)         |
| `scripts/incident/provider-mismatch.sh` | Settlement mismatch simulation (executable)          |
| `scripts/incident/double-post.sh`       | Duplicate POST / idempotency simulation (executable) |
| `docs/runbooks/incident-response.md`    | Incident response procedure                          |
| `docs/runbooks/disaster-recovery.md`    | Escalation and recovery procedure                    |
| This folder                             | Six standard assessment evidence files               |

## Files not changed

No application code, migration, secret or credential was modified. The scripts read local state
only when `DATABASE_URL` is set.
