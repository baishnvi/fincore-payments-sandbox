# Assessment 15 · Financial incident simulation

**Objective (from the brief).** Simulate likely financial incidents, show how the system detects
them and demonstrate a rehearsed response without harming data or contacting a provider.

## What was built

| Script / document                       | Scenario                                                                    |
| --------------------------------------- | --------------------------------------------------------------------------- |
| `scripts/incident/replay-refresh.sh`    | A consumed refresh token is replayed; session family revocation is expected |
| `scripts/incident/lockout.sh`           | Repeated failed logins / credential stuffing                                |
| `scripts/incident/provider-mismatch.sh` | Provider settlement amount differs from the ledger amount                   |
| `scripts/incident/double-post.sh`       | A transfer POST is retried with the same idempotency key                    |
| `docs/runbooks/incident-response.md`    | Severity, roles, first 10 minutes, triage table, recovery and post-incident |
| `docs/runbooks/disaster-recovery.md`    | Escalation path when data loss or corruption is confirmed                   |

## Harmless-by-design rules

Every script:

1. Sends **no HTTP request** and contacts **no provider**.
2. Writes **no database row**, revokes no session, and posts no money.
3. Prints the expected system behaviour and the operator response.
4. Optionally performs a **read-only** `psql` query when `DATABASE_URL` is configured; if the table
   is missing (a pending migration), it prints an informative message and continues.
5. Is executable and passes `bash -n`.

## Detection signals mapped to evidence

| Signal                                   | Source                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------- |
| `auth.refresh.reuse_detected` audit rows | `identity.service.ts` refresh rotation logic; counted by `replay-refresh.sh`    |
| `auth.login.failed` audit rows           | `identity.service.ts`; counted by `lockout.sh`                                  |
| Settlement vs ledger difference          | `settlements` table exact `NUMERIC`; compared locally by `provider-mismatch.sh` |
| Duplicate idempotency key                | `idempotency_keys` in migration 0005; explained by `double-post.sh`             |
| Ledger imbalance                         | `ledger_invariant_violations` view, checked in the incident runbook             |

## Response principles

- Preserve evidence first (logs and append-only audit rows), then contain.
- Revoke compromised session families, but do not permanently lock out legitimate users.
- Correct money with reversing postings, never `UPDATE` of ledger rows.
- If the database is untrustworthy, escalate to disaster recovery and a verified backup.
- Report facts, not speculation: impact, time, owner and next update.

## Acceptance-criteria mapping

| Criterion                     | Evidence                                                            |
| ----------------------------- | ------------------------------------------------------------------- |
| Simulated financial incidents | Four executable, harmless scripts                                   |
| Detection explained           | Each script names the audit/table signal and the runbook triage row |
| Response documented           | `docs/runbooks/incident-response.md`                                |
| Safe execution                | Read-only queries only; real output in `TEST-REPORT.txt`            |
| Honest limitations            | No real provider, no pager, no customers, no money moved            |

## Known limitations

- No real incident occurred and no production telemetry was queried.
- Audit counts were zero locally because the demo database has no simulated traffic.
- The read-only lookup in `double-post.sh` is empty in the demo database because the synthetic key
  was never used; before `make demo` applied migration 0005 it printed a "relation does not exist"
  notice instead. Both results are documented in `TEST-REPORT.txt`.
- No alerting, paging or automated session revocation is configured.
