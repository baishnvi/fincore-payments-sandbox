#!/usr/bin/env bash
# Post-deployment smoke check: API liveness, API readiness and analytics health.
#
# Usage:
#   API_URL=http://127.0.0.1:4100 ANALYTICS_URL=http://127.0.0.1:8100 bash scripts/smoke.sh

set -euo pipefail

API_URL="${API_URL:-${API_BASE_URL:-http://127.0.0.1:4100}}"
ANALYTICS_URL="${ANALYTICS_URL:-http://127.0.0.1:8100}"

if ! command -v curl >/dev/null 2>&1; then
  echo "FAIL: curl is required." >&2
  exit 2
fi

failures=0

check_json_status() {
  local label="$1" url="$2" expected="$3"
  local body
  if ! body="$(curl -fsS --max-time 10 --retry 5 --retry-delay 1 --retry-connrefused "$url" 2>&1)"; then
    echo "FAIL: $label unreachable at $url"
    echo "  $body"
    failures=$((failures + 1))
    return 0
  fi
  if printf '%s' "$body" | grep -Eq "\"status\"[[:space:]]*:[[:space:]]*\"$expected\""; then
    echo "PASS: $label ($url) -> $body"
  else
    echo "FAIL: $label expected status=$expected, got: $body"
    failures=$((failures + 1))
  fi
}

check_json_status "api /health" "$API_URL/health" ok
check_json_status "api /ready" "$API_URL/ready" ready

if body="$(curl -fsS --max-time 10 --retry 5 --retry-delay 1 --retry-connrefused "$ANALYTICS_URL/health" 2>&1)"; then
  echo "PASS: analytics /health ($ANALYTICS_URL/health) -> $body"
else
  echo "FAIL: analytics /health unreachable at $ANALYTICS_URL/health"
  echo "  $body"
  failures=$((failures + 1))
fi

if [[ "$failures" -gt 0 ]]; then
  echo "FAIL: $failures smoke check(s) failed." >&2
  exit 1
fi
echo "PASS: all smoke checks succeeded."
