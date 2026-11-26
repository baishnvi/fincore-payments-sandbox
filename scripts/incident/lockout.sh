#!/usr/bin/env bash
# Simulation: repeated failed logins for one account.
# Harmless by design: no HTTP request is sent to any API or identity provider.
# The loop below only prints what an attacker would do; counts are read-only.
#
# Usage: bash scripts/incident/lockout.sh [attempts]   (default: 5)

set -euo pipefail

ATTEMPTS="${1:-5}"
if ! [[ "$ATTEMPTS" =~ ^[0-9]+$ ]] || [[ "$ATTEMPTS" -lt 1 || "$ATTEMPTS" -gt 100 ]]; then
  echo "Usage: bash scripts/incident/lockout.sh [1..100]" >&2
  exit 2
fi

cat <<'TEXT'
SCENARIO · credential-stuffing / lockout
  - An attacker sends many wrong passwords for one user.
  - Every failure writes audit action 'auth.login.failed' (with no password in it).
  - Defensive response: rate-limit by IP and account, require MFA step-up,
    revoke active sessions only if a compromise is confirmed.
  - Do NOT lock a legitimate customer out forever: use a short exponential delay.
TEXT

echo
echo "Dry-run attempts (nothing is sent):"
for i in $(seq 1 "$ATTEMPTS"); do
  printf '  attempt %s: POST /auth/login {email: user@example.invalid, password: <wrong>}\n' "$i"
done

if [[ -n "${DATABASE_URL:-}" ]] && command -v psql >/dev/null 2>&1; then
  echo
  echo "Read-only failed-login count from the last hour:"
  psql "$DATABASE_URL" -X -At -c \
    "SELECT count(*) FROM audit_log WHERE action = 'auth.login.failed' AND created_at > now() - interval '1 hour'" \
    || echo "INFO: audit query unavailable (database may not be migrated yet)."
else
  echo
  echo "INFO: DATABASE_URL/psql not set; skipped the read-only audit query."
fi

echo
echo "SIMULATION COMPLETE: no login was attempted and no account was changed."
