# Demo script · Assessment 15

## 1. Run all four simulations

```bash
cd /Users/pankaj/baishnviProject
set -a; . ./.env; set +a
bash scripts/incident/replay-refresh.sh
bash scripts/incident/lockout.sh 3
bash scripts/incident/provider-mismatch.sh
bash scripts/incident/double-post.sh SIM-DOUBLE-POST-0001
```

Expected: each script prints the scenario, its expected signal, a read-only count where possible,
and `SIMULATION COMPLETE: ... no row was written`. See `TEST-REPORT.txt` for exact local output.

## 2. Show that nothing changed

```bash
set -a; . ./.env; set +a
psql "$DATABASE_URL" -At -c "SELECT count(*) FROM ledger_invariant_violations;"
psql "$DATABASE_URL" -At -c \
  "SELECT count(*) FROM audit_log WHERE created_at > now() - interval '1 minute';"
bash scripts/check-migrations.sh
```

Expected: `0` violations, no new audit rows from the simulations, and `PASS` from the checksum script.

## 3. Walk the response

```bash
grep -n '^##\|^| SEV' docs/runbooks/incident-response.md
```

Explain: declare severity, freeze deploys, preserve logs, triage by signal, contain, correct with a
reversing posting, verify, communicate, write a blameless post-incident note.

## 4. Practise the numbers

```bash
bash scripts/incident/provider-mismatch.sh 1000.0000 999.5000
bash scripts/incident/provider-mismatch.sh 1000.0000 1000.0000
```

Expected: `MISMATCH` with `0.5000` difference, then `MATCH`. Say: "Exact decimal comparison; never
float, never an edit to a ledger row."

## 5. Escalation

```bash
grep -n '^|' docs/runbooks/disaster-recovery.md | head -20
```

Expected: decision table covering app-only failure, volume intact, volume lost and logical
corruption, with fictional RTO/RPO targets.

## 6. Close

"These are rehearsals, not incidents: harmless local scripts, read-only checks and documented
responses. No provider, customer or production system was touched."
