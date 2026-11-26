# Review questions · Assessment 15

**1. What happens on refresh-token replay?**
Rotation marks the old token used under a row lock. A replay is detected, an
`auth.refresh.reuse_detected` audit row is written, and the session family is revoked.

**2. Why revoke the whole family?**
R2 was derived from R1. If R1 is compromised, every token in that family must be considered
compromised.

**3. How do you handle credential stuffing without harming customers?**
Rate-limit by IP and account, require MFA step-up, use short exponential delays, and revoke sessions
only on confirmed compromise.

**4. Why are audit rows essential?**
They are append-only evidence of who did what and when. They must never be deleted during cleanup.

**5. How is a provider mismatch handled?**
Treat it as a reconciliation exception: quarantine the settlement, get the provider statement,
compare exact `NUMERIC` amounts, and resolve with a compensating posting if confirmed.

**6. Why not edit a ledger entry to match the provider?**
Ledger rows are immutable by database trigger. Corrections are reversing postings with a reference
to the original, preserving auditability.

**7. What stops a double posting?**
`idempotency_keys` in migration 0005 has a unique `(scope, user_id, key)`; a retry returns the
stored response instead of posting again.

**8. Are the scripts dangerous?**
No. They print scenarios, do local arithmetic and optionally run read-only SQL. No HTTP call, no
provider call, no write.

**9. What did the local double-post query show?**
After `make demo`, an empty result: the synthetic idempotency key was never used. Before migration
0005 was applied it printed `ERROR: relation "idempotency_keys" does not exist`; the script reports
that instead of pretending the table is present. Both runs are recorded in `TEST-REPORT.txt`.

**10. What are the incident roles?**
Incident commander, operator, scribe and communicator; one person may hold several roles locally.

**11. What are the escalation triggers?**
Ledger invariant violations, confirmed auth bypass, money moved incorrectly, or an untrustworthy
database. Those move the response to the disaster recovery runbook.

**12. What is deliberately simulated rather than real?**
Alerts, paging, customers, providers, cloud systems, automated revocation and production telemetry.
The targets and counts are exercise artefacts.
