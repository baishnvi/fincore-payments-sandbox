# Practice changes · Assessment 14

## Exercise 1 · Add backup retention

**Ask:** "Keep only the last seven daily backups."

**Where:** `scripts/backup.sh`, after a successful dump:

```
find "$OUT_DIR" -name 'fincore-*.dump' -type f | sort | head -n -7 | while read -r old; do
  echo "Removing old backup: $old"
  rm -f "$old"
done
```

**Prove it:** create nine dummy files in a temporary output directory and run the cleanup; only the
newest seven remain.

## Exercise 2 · Add a restore dry-run flag

**Ask:** "Let reviewers see the plan without writing data."

**Where:** `scripts/restore.sh`, add `--dry-run` and skip the `pg_restore` call while still printing
the target database name and commands.

**Prove it:** `bash scripts/restore.sh backup.dump --confirm=RESTORE --dry-run` exits 0 and makes no
connection. Verify with `psql` that no rows changed.

## Exercise 3 · Add a readiness dependency to smoke

**Ask:** "Do not run smoke checks until Postgres is ready."

**Where:** `scripts/smoke.sh`, add an optional `DATABASE_URL` check with `pg_isready` before the HTTP
checks.

**Prove it:** stop Postgres and confirm the script reports the database failure before attempting
HTTP requests.

## If asked for a real cloud deployment

State that no cloud account, domain or certificate exists. Provide the compose overlay and the
runbooks as the deployable contract; do not invent a live URL or credentials.
