#!/usr/bin/env bash
# Create a consistent, compressed custom-format PostgreSQL backup.
#
# Usage:
#   DATABASE_URL=postgres://... bash scripts/backup.sh [output-directory]
#
# Safety: no password is printed, existing files are never overwritten, and
# the dump is verified with pg_restore --list before the script succeeds.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="${1:-$ROOT/backups}"
DB_URL="${DATABASE_URL:-}"

if [[ -z "$DB_URL" ]]; then
  echo "Usage: DATABASE_URL=postgres://... bash scripts/backup.sh [output-directory]" >&2
  exit 2
fi
if [[ "$DB_URL" == *CHANGE_ME* ]]; then
  echo "FAIL: DATABASE_URL contains a placeholder. Refusing to back up." >&2
  exit 2
fi
for tool in pg_dump pg_restore; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "FAIL: $tool is required." >&2
    exit 2
  fi
done
if [[ "$OUT_DIR" == "$ROOT/db" || "$OUT_DIR" == "$ROOT/scripts" ]]; then
  echo "FAIL: choose an output directory outside db/ and scripts/." >&2
  exit 2
fi

mkdir -p "$OUT_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)-$$"
FILE="$OUT_DIR/fincore-$STAMP.dump"
if [[ -e "$FILE" ]]; then
  echo "FAIL: $FILE already exists; refusing to overwrite." >&2
  exit 1
fi

echo "Creating backup (destination: $FILE) ..."
pg_dump --format=custom --compress=9 --no-owner --no-acl --file="$FILE" "$DB_URL"
pg_restore --list "$FILE" >/dev/null

echo "PASS: backup created and verified."
ls -lh "$FILE"
echo "Restore with: RESTORE_TARGET_URL=<target> bash scripts/restore.sh $FILE --confirm=RESTORE"
