#!/usr/bin/env bash
# Simulation: an already-rotated refresh token is presented a second time.
# Harmless by design: this script sends no HTTP request, revokes nothing and
# writes nothing. It prints the expected sequence and, if DATABASE_URL is set,
# performs one read-only audit query.
#
# Usage: bash scripts/incident/replay-refresh.sh

set -euo pipefail

cat <<'TEXT'
SCENARIO · refresh-token replay
  1. Login issues refresh token R1 (session family F).
  2. /auth/refresh consumes R1, marks it used and issues R2 in the same family.
  3. Attacker replays R1. The row lock in refreshTokens() sees used_at IS NOT NULL.
  4. Service writes audit action 'auth.refresh.reuse_detected' and revokes family F.
  5. Both R1 and R2 now fail; the user must log in again.
EXPECTED SIGNAL: a spike in auth.refresh.reuse_detected audit rows.
EXPECTED RESPONSE: revoke the family, keep the audit row, notify the user; never delete evidence.
TEXT

if [[ -n "${DATABASE_URL:-}" ]] && command -v psql >/dev/null 2>&1; then
  echo
  echo "Read-only audit count from the last hour:"
  psql "$DATABASE_URL" -X -At -c \
    "SELECT count(*) FROM audit_log WHERE action = 'auth.refresh.reuse_detected' AND created_at > now() - interval '1 hour'" \
    || echo "INFO: audit query unavailable (database may not be migrated yet)."
else
  echo
  echo "INFO: DATABASE_URL/psql not set; skipped the read-only audit query."
fi

echo
echo "SIMULATION COMPLETE: no token was issued, no session was revoked, no row was written."
