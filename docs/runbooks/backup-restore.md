# Runbook · backup and restore

**Fictional targets** (agreed for this exercise, not measured in production): RPO 15 minutes,
RTO 60 minutes for a full database restore. Backup retention: 7 daily and 4 weekly copies.
Backups are synthetic/local; no off-site storage or encryption key is configured here.

## Backup

```bash
DATABASE_URL=postgres://<user>@127.0.0.1:5432/fincore_dev bash scripts/backup.sh
# optional destination:
DATABASE_URL=postgres://... bash scripts/backup.sh /path/to/backups
```

`scripts/backup.sh` uses `pg_dump --format=custom --compress=9 --no-owner --no-acl`, writes a UTC
timestamped file, refuses to overwrite an existing file, never prints the connection string, and
verifies the archive with `pg_restore --list`. Store the file outside the repository; `.gitignore`
must not be relied on to protect a dump.

Suggested schedule when a real deployment exists: `pg_dump` every 15 minutes with WAL archiving
for point-in-time recovery, daily full copy retained 7 days, weekly copy retained 4 weeks, with
encryption at rest and a restore drill every month. **None of that is configured here** - this is a
local policy statement only.

## Verify a backup without restoring

```bash
pg_restore --list backups/fincore-<timestamp>.dump | head -40
sha256 backups/fincore-<timestamp>.dump > backups/SHA256SUMS   # shasum -a 256 on macOS
```

## Restore (destructive)

```bash
RESTORE_TARGET_URL=postgres://<user>@127.0.0.1:5432/fincore_restore_test \
  bash scripts/restore.sh backups/fincore-<timestamp>.dump --confirm=RESTORE
```

Safety gates built into `scripts/restore.sh`:

- `--confirm=RESTORE` is mandatory.
- The target must be given explicitly (`RESTORE_TARGET_URL` or `--target-url`).
- Targets containing `prod` require `--allow-production` and an approved change window.
- Placeholder URLs and unreadable dumps are refused.
- The target `public` schema must be empty. Restore into a freshly created database; the script
  refuses to mix old and new objects. This also avoids a PostgreSQL 18 `pg_restore --clean` ordering
  problem where a view was created before the domain types it references.
- `--single-transaction --exit-on-error` makes the restore atomic.
- Migration checksums are verified after the restore.

Always create a fresh dump of the current database **before** a restore: restoring replaces rows.

## Restore drill (monthly, 20 minutes)

```bash
createdb fincore_restore_test
RESTORE_TARGET_URL=postgres://<user>@127.0.0.1:5432/fincore_restore_test \
  bash scripts/restore.sh backups/fincore-<timestamp>.dump --confirm=RESTORE
psql postgres://<user>@127.0.0.1:5432/fincore_restore_test -At -c \
  "SELECT count(*) FROM ledger_invariant_violations;"
# expected: 0
dropdb fincore_restore_test
```

If the invariant query returns anything but zero, treat the backup as unsuitable and escalate;
do not use it for recovery.

## What is simulated

No off-site bucket, no KMS, no scheduled cron, no cloud snapshot and no real production database
exist. These commands operate on local PostgreSQL only.
