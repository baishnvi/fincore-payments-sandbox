# Runbook · incident response

**Scope.** A simulated financial incident in the local stack. No pager, no customers, no provider
and no cloud account are involved. Fictional targets: acknowledge in 5 minutes, contain in
15 minutes, restore service within RTO 30 minutes, lose no more than RPO 15 minutes of data.

## Severity and roles

| Severity | Example                                   | Response                             |
| -------- | ----------------------------------------- | ------------------------------------ |
| SEV1     | Money moved incorrectly, ledger violation | Immediate, all hands, freeze deploys |
| SEV2     | Auth bypass, token replay spike           | 15 minutes, security lead            |
| SEV3     | One endpoint degraded, no money impact    | Next working day                     |

Roles: incident commander (decisions), operator (commands), scribe (timeline), communicator
(status updates). One person can hold several roles in this exercise.

## First 10 minutes

```bash
# 1. Declare and record time.
date -u +%Y-%m-%dT%H:%M:%SZ

# 2. Freeze deploys. No one pushes a fix until the commander approves.

# 3. Gather evidence before changing anything.
docker compose ps
docker compose logs --tail=200 api > /tmp/fincore-api-incident.log
docker compose logs --tail=200 worker > /tmp/fincore-worker-incident.log
psql "$DATABASE_URL" -At -c \
  "SELECT count(*) FROM ledger_invariant_violations;"
```

Never paste tokens, passwords, full request bodies or customer PII into tickets. Audit rows are
append-only; preserve them.

## Triage by signal

| Signal                              | Simulation                                   | Likely action                                     |
| ----------------------------------- | -------------------------------------------- | ------------------------------------------------- |
| `auth.refresh.reuse_detected` spike | `bash scripts/incident/replay-refresh.sh`    | Revoke session family, force re-login             |
| Many `auth.login.failed` rows       | `bash scripts/incident/lockout.sh 5`         | Rate-limit, verify MFA, do not permanently lock   |
| Provider amount != ledger amount    | `bash scripts/incident/provider-mismatch.sh` | Quarantine settlement, reconcile, compensate      |
| Duplicate transfer reported         | `bash scripts/incident/double-post.sh`       | Check idempotency key; return original result     |
| `ledger_invariant_violations` > 0   | read-only query above                        | SEV1: freeze posting, investigate source, reverse |

All four simulation scripts are harmless: no HTTP request, no provider call, no write. See
`docs/assessments/15-financial-incident-simulation/`.

## Containment and recovery

1. Preserve logs and audit rows before any fix.
2. Stop the affected writer if money is at risk: `docker compose stop worker`.
3. Revoke compromised sessions in the database only with an approved change; keep audit rows.
4. Correct money with a **reversing posting**, never an `UPDATE` of ledger entries.
5. If data is corrupt beyond a local correction, follow `docs/runbooks/disaster-recovery.md`.
6. Verify with `bash scripts/smoke.sh`, `bash scripts/check-migrations.sh` and the invariant query.
7. Resume the worker and watch logs for 15 minutes.

## Communication template

```
Incident: <id> / <severity>
Started (UTC): <time>
Impact: <feature and count, no personal data>
Current status: investigating | contained | monitoring | resolved
Next update: <time>
```

## Post-incident (48 hours)

Write a blameless timeline, contributing factors, detection gap, corrective action and owner. Add
a regression test for each cause. If a runbook step was wrong, update it in the same change.
