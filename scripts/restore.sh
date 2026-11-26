#!/usr/bin/env bash
# Restore a pg_dump custom-format backup into an explicitly named database.
#
# Usage:
#   RESTORE_TARGET_URL=postgres://... bash scripts/restore.sh BACKUP.dump --confirm=RESTORE
#   bash scripts/restore.sh BACKUP.dump --confirm=RESTORE \
#     --target-url postgres://... [--allow-production]
#
# Safety gates: explicit confirmation, explicit target, readable dump,
# production-looking targets require --allow-production, and the whole restore
# runs in one transaction so a failure rolls back.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

usage() {
  echo "Usage: bash scripts/restore.sh BACKUP.dump --confirm=RESTORE \\
       [--target-url postgres://...] [--allow-production]" >&2
}

FILE="${1:-}"
if [[ -z "$FILE" || "$FILE" == "-h" || "$FILE" == "--help" ]]; then
  usage
  exit 2
fi
shift

CONFIRM=""
TARGET_URL="${RESTORE_TARGET_URL:-${DATABASE_URL:-}}"
ALLOW_PRODUCTION="${ALLOW_PRODUCTION_RESTORE:-no}"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --confirm=*) CONFIRM="${1#*=}" ;;
    --target-url)
      shift
      TARGET_URL="${1:-}"
      ;;
    --allow-production) ALLOW_PRODUCTION=yes ;;
    -h|--help) usage; exit 0 ;;
    *)
      echo "Unknown option: $1" >&2
      usage
      exit 2
      ;;
  esac
  shift
done

if [[ "$CONFIRM" != "RESTORE" ]]; then
  echo "FAIL: add --confirm=RESTORE to acknowledge that existing data will be replaced." >&2
  exit 2
fi
if [[ -z "$TARGET_URL" ]]; then
  echo "FAIL: set RESTORE_TARGET_URL or pass --target-url." >&2
  exit 2
fi
if [[ "$TARGET_URL" == *CHANGE_ME* ]]; then
  echo "FAIL: target URL contains a placeholder." >&2
  exit 2
fi
if [[ "$TARGET_URL" == *prod* && "$ALLOW_PRODUCTION" != "yes" ]]; then
  echo "FAIL: target looks like production; add --allow-production only with an approved window." >&2
  exit 2
fi
if [[ ! -f "$FILE" ]]; then
  echo "FAIL: backup file not found: $FILE" >&2
  exit 2
fi
if ! command -v pg_restore >/dev/null 2>&1; then
  echo "FAIL: pg_restore is required." >&2
  exit 2
fi
if ! pg_restore --list "$FILE" >/dev/null 2>&1; then
  echo "FAIL: $FILE is not a readable pg_dump custom-format archive." >&2
  exit 2
fi
if ! command -v psql >/dev/null 2>&1; then
  echo "FAIL: psql is required." >&2
  exit 2
fi

# A restore replaces a whole database. Requiring an empty public schema avoids
# mixing old and new objects, and avoids pg_restore --clean dropping domain
# types before the views that depend on them (observed with PostgreSQL 18).
OBJECT_COUNT="$(psql "$TARGET_URL" -X -At -v ON_ERROR_STOP=1 -c \
  "SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r','v','m','S','c','f','p','I')")"
if [[ "$OBJECT_COUNT" != "0" ]]; then
  echo "FAIL: target public schema is not empty ($OBJECT_COUNT relations)." >&2
  echo "Restore into a freshly created database. Do not mix old and new objects." >&2
  exit 2
fi

echo "Restoring $FILE (target host/database withheld) ..."
pg_restore \
  --dbname "$TARGET_URL" \
  --no-owner \
  --no-acl \
  --single-transaction \
  --exit-on-error \
  "$FILE"

echo "PASS: restore completed. Verifying migration checksums ..."
DATABASE_URL="$TARGET_URL" bash "$ROOT/scripts/check-migrations.sh"
