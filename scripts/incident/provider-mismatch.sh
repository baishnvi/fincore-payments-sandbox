#!/usr/bin/env bash
# Simulation: a provider settlement file disagrees with the ledger.
# Harmless by design: no provider is contacted. Two synthetic amounts are
# compared locally; the optional database query is read-only.
#
# Usage: bash scripts/incident/provider-mismatch.sh [ledger_amount] [provider_amount]

set -euo pipefail

LEDGER="${1:-1000.0000}"
PROVIDER="${2:-999.5000}"

if ! [[ "$LEDGER" =~ ^[0-9]+(\.[0-9]{1,4})?$ && "$PROVIDER" =~ ^[0-9]+(\.[0-9]{1,4})?$ ]]; then
  echo "Amounts must be non-negative with at most four decimals." >&2
  exit 2
fi

cat <<'TEXT'
SCENARIO · provider / ledger mismatch
  - The provider reports a settlement of P; the ledger records L.
  - Compare exact NUMERIC values, never floats. A difference is a reconciliation
    exception, not a reason to edit a ledger entry.
  - Response: quarantine the settlement, open an exception, request the provider
    statement, and resolve with a reversing/compensating posting if confirmed.
TEXT

echo
echo "Ledger amount:   $LEDGER"
echo "Provider amount: $PROVIDER"
if [[ "$LEDGER" == "$PROVIDER" ]]; then
  echo "RESULT: MATCH (synthetic values are equal)."
else
  echo "RESULT: MISMATCH. Difference (ledger - provider):"
  awk -v l="$LEDGER" -v p="$PROVIDER" 'BEGIN { printf "  %.4f\n", l - p }'
fi

if [[ -n "${DATABASE_URL:-}" ]] && command -v psql >/dev/null 2>&1; then
  echo
  echo "Read-only pending settlement count:"
  psql "$DATABASE_URL" -X -At -c \
    "SELECT count(*) FROM settlements WHERE status = 'pending'" \
    || echo "INFO: settlement query unavailable (database may not be migrated yet)."
else
  echo
  echo "INFO: DATABASE_URL/psql not set; skipped the read-only settlement query."
fi

echo
echo "SIMULATION COMPLETE: no settlement was changed and no provider was contacted."
