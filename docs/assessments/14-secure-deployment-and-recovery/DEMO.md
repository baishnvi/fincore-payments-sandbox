# Demo script · Assessment 14

## 1. Show the hardened overlay

```bash
grep -n 'restart:\|read_only\|cap_drop\|no-new-privileges\|ports: !override\|limits:\|JWT_SECRET' \
  docker-compose.prod.yml
```

Expected: restart policies, read-only app containers, dropped capabilities, resource limits,
removed DB/Redis host ports and environment placeholders for secrets.

## 2. Create and verify a backup

```bash
set -a; . ./.env; set +a
bash scripts/backup.sh /private/var/folders/jt/f11t48_j5w107w7rt7ldh1b40000gn/T/fincore-demo
pg_restore --list /private/var/folders/jt/f11t48_j5w107w7rt7ldh1b40000gn/T/fincore-demo/*.dump | head -20
```

Expected: `PASS: backup created and verified.` and a readable archive listing. No password is
printed. Use a temporary directory outside the repository.

## 3. Show the restore safety gate

```bash
RESTORE_TARGET_URL=postgres://<user>@127.0.0.1:5432/fincore_demo \
  bash scripts/restore.sh /path/to/backup.dump
```

Expected: `FAIL: add --confirm=RESTORE ...` with exit code 2. Nothing was restored. Then explain the
full command in `docs/runbooks/backup-restore.md`.

## 4. Verify deployment health (when Docker is running)

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml config --quiet
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
bash scripts/smoke.sh
```

Expected: three PASS lines from `smoke.sh` (API health, API readiness, analytics health). With no
stack running, the script fails loudly - see `TEST-REPORT.txt`.

## 5. Verify data integrity after a change

```bash
set -a; . ./.env; set +a
bash scripts/check-migrations.sh
psql "$DATABASE_URL" -At -c "SELECT count(*) FROM ledger_invariant_violations;"
```

Expected: `PASS: applied migrations match their files.` and `0`.

## 6. Close

"Deployment hardening, backup integrity and restore gates are implemented; cloud deployment and
real recovery targets remain simulated and are labelled as such."
