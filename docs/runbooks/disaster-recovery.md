# Runbook · disaster recovery

**Fictional targets** (not measured): RTO 30 minutes for the API stack, RTO 60 minutes for full
database recovery, RPO 15 minutes. These numbers are exercise targets used to decide which path to
take; there is no cloud region, no standby cluster and no real failover in this project.

## Decision tree

| Situation                                | Path                                                            |
| ---------------------------------------- | --------------------------------------------------------------- |
| App container broken, database healthy   | Rebuild image, redeploy, smoke test (no restore)                |
| Database container broken, volume intact | Recreate container with the same named volume, smoke test       |
| Database volume lost, backup available   | Restore from `scripts/backup.sh` dump (see below)               |
| No usable backup, migrations available   | Rebuild empty DB from migrations; **data is lost** - declare it |
| Ledger logically corrupt                 | Freeze posting, reverse entries; do not blindly restore         |

## Rebuild from migrations (empty database)

```bash
docker compose up -d postgres redis
docker compose run --rm api pnpm db:migrate
DATABASE_URL=postgres://... bash scripts/check-migrations.sh
docker compose up -d --build api analytics web
bash scripts/smoke.sh
```

This reproduces schema and constraints but **not** customer data. Only use it when the data loss is
acknowledged in the incident record.

## Restore from backup

```bash
# 1. Provision an empty target database (do not point at the live DB by accident).
createdb fincore_restore_test

# 2. Restore atomically with the explicit confirmation gate.
RESTORE_TARGET_URL=postgres://<user>@127.0.0.1:5432/fincore_restore_test \
  bash scripts/restore.sh backups/fincore-<timestamp>.dump --confirm=RESTORE

# 3. Prove integrity before pointing services at it.
psql postgres://<user>@127.0.0.1:5432/fincore_restore_test -At -c \
  "SELECT count(*) FROM ledger_invariant_violations;"     # expect 0
psql postgres://<user>@127.0.0.1:5432/fincore_restore_test -At -c \
  "SELECT version, applied_at FROM schema_migrations ORDER BY version;"

# 4. Switch the API DATABASE_URL to the restored database, then verify.
bash scripts/smoke.sh
```

Pointing services at a restored database is a manual configuration change in this exercise; no
automated DNS cutover exists. Record the exact time of the switch for RPO accounting.

## Validation checklist

- [ ] `bash scripts/check-migrations.sh` passes on the recovered database.
- [ ] `ledger_invariant_violations` is empty.
- [ ] Trial balance debits equal credits per currency.
- [ ] `bash scripts/smoke.sh` passes (API health, readiness, analytics health).
- [ ] Audit rows and idempotency keys are present after restore.
- [ ] Incident commander signs off on data loss window.

## Honest limitations

No real cloud deployment, cross-region replication, point-in-time recovery, secret manager,
off-site backup, automated failover or measured RTO/RPO exists. Everything above is local Docker
and PostgreSQL with synthetic data. The targets are fictional so the team can practise making
recovery decisions, not claims about a production system.
