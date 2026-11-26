#!/usr/bin/env bash
# Simulation: the same transfer POST is delivered twice (client retry).
# Harmless by design: no HTTP request is made. It explains the idempotency
# contract and optionally performs a read-only lookup of one key.
#
# Usage: bash scripts/incident/double-post.sh [idempotency-key]

set -euo pipefail

KEY="${1:-SIM-DOUBLE-POST-0001}"

cat <<'TEXT'
SCENARIO · duplicate transfer submission
  - Client sends POST /transactions/transfer with Idempotency-Key: K.
  - Load balancer retries the same request after a timeout.
  - idempotency_keys (0005_transfer_engine.sql) has a unique key: the second
    request returns the first result instead of posting a second transfer.
  - Response if a duplicate is found: report the existing transaction, keep the
    audit trail, and explain to the client that the first call succeeded.
TEXT

echo
echo "Synthetic request 1: Idempotency-Key: $KEY  -> creates transaction T"
echo "Synthetic request 2: Idempotency-Key: $KEY  -> returns transaction T (no new posting)"
echo
echo "Illustrative read-only lookup (not executed unless DATABASE_URL is set):"
echo "  SELECT scope, status, response FROM idempotency_keys WHERE key = '$KEY' LIMIT 5;"

if [[ -n "${DATABASE_URL:-}" ]] && command -v psql >/dev/null 2>&1; then
  echo
  echo "Read-only lookup result:"
  psql "$DATABASE_URL" -X -At -c \
    "SELECT scope, status, response FROM idempotency_keys WHERE key = '$KEY' LIMIT 5" \
    || echo "INFO: idempotency table unavailable (migration 0005 not applied yet)."
else
  echo
  echo "INFO: DATABASE_URL/psql not set; skipped the read-only lookup."
fi

echo
echo "SIMULATION COMPLETE: no transfer was posted and no row was written."
