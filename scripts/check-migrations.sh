#!/usr/bin/env bash
# Compare the checksum of every applied migration in schema_migrations with the
# current file on disk. An edited applied migration is a governance failure:
# add a new numbered migration instead.
#
# Usage:
#   DATABASE_URL=postgres://... bash scripts/check-migrations.sh
#   TEST_DATABASE_URL=postgres://... bash scripts/check-migrations.sh
#   MIGRATIONS_DIR=/path/to/migrations bash scripts/check-migrations.sh

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS_DIR="${MIGRATIONS_DIR:-$ROOT/db/migrations}"
DB_URL="${DATABASE_URL:-${TEST_DATABASE_URL:-}}"

if [[ -z "$DB_URL" ]]; then
  echo "FAIL: set DATABASE_URL or TEST_DATABASE_URL before running this check." >&2
  exit 2
fi
if [[ "$DB_URL" == *CHANGE_ME* ]]; then
  echo "FAIL: database URL contains a placeholder. Refusing to connect." >&2
  exit 2
fi
if ! command -v psql >/dev/null 2>&1; then
  echo "FAIL: psql is required." >&2
  exit 2
fi
if [[ ! -d "$MIGRATIONS_DIR" ]]; then
  echo "FAIL: migrations directory not found: $MIGRATIONS_DIR" >&2
  exit 2
fi

if command -v shasum >/dev/null 2>&1; then
  file_checksum() { shasum -a 256 "$1" | awk '{print $1}'; }
elif command -v sha256sum >/dev/null 2>&1; then
  file_checksum() { sha256sum "$1" | awk '{print $1}'; }
else
  echo "FAIL: need shasum or sha256sum to calculate a checksum." >&2
  exit 2
fi

ROWS="$(mktemp "${TMPDIR:-/tmp}/fincore-migrations.XXXXXX")"
trap 'rm -f "$ROWS"' EXIT

if ! psql "$DB_URL" -X -At -F '|' -v ON_ERROR_STOP=1 \
    -c 'SELECT version, checksum FROM schema_migrations ORDER BY version' >"$ROWS"; then
  echo "FAIL: could not read schema_migrations. Run the migration runner first." >&2
  exit 2
fi

failures=0
applied=0
while IFS='|' read -r version stored_checksum; do
  [[ -z "$version" ]] && continue
  applied=$((applied + 1))
  file="$MIGRATIONS_DIR/$version.sql"
  if [[ ! -f "$file" ]]; then
    echo "FAIL: applied migration $version has no matching file at $file"
    failures=$((failures + 1))
    continue
  fi
  actual_checksum="$(file_checksum "$file")"
  stored_lower="$(printf '%s' "$stored_checksum" | tr '[:upper:]' '[:lower:]')"
  actual_lower="$(printf '%s' "$actual_checksum" | tr '[:upper:]' '[:lower:]')"
  if [[ "$actual_lower" != "$stored_lower" ]]; then
    echo "FAIL: migration $version was modified after being applied"
    echo "  stored:  $stored_lower"
    echo "  on disk: $actual_lower"
    failures=$((failures + 1))
  else
    echo "OK: $version"
  fi
done <"$ROWS"

files=0
for file in "$MIGRATIONS_DIR"/*.sql; do
  [[ -e "$file" ]] || continue
  files=$((files + 1))
  version="$(basename "$file" .sql)"
  if ! cut -d '|' -f 1 "$ROWS" | grep -Fxq "$version"; then
    echo "INFO: $version is on disk but not applied (pending migration)"
  fi
done

echo "Checked $applied applied migration(s) against $files migration file(s)."
if [[ "$failures" -gt 0 ]]; then
  echo "FAIL: $failures checksum problem(s). Add a new migration; never edit applied history." >&2
  exit 1
fi
echo "PASS: applied migrations match their files."
