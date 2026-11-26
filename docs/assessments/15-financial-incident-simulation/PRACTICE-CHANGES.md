# Practice changes · Assessment 15

## Exercise 1 · Add a fifth simulation: impossible refund

**Ask:** "Simulate a refund larger than the original payment."

**Where:** new `scripts/incident/over-refund.sh` following the same shape: explanation, no writes,
optional read-only query against `transactions`/`ledger_entries`.

```
original_amount=100.0000
refund_amount=150.0000
awk -v o=100 -v r=150 'BEGIN { if (r > o) print "BLOCK: refund exceeds original" }'
```

**Prove it:** `bash -n scripts/incident/over-refund.sh` and run it; no row must change.

## Exercise 2 · Turn a simulation into a test

**Ask:** "Prove the idempotency rule in the test suite."

**Where:** add a test in `services/api/test/` that calls the transfer service twice with the same
key and asserts one posted transaction. An existing example is `test/transfers.test.ts`.

**Prove it:** `pnpm --filter @fincore/api test` reports the new test passing.

## Exercise 3 · Add a timeline template

**Ask:** "Standardise the incident record."

**Where:** `docs/runbooks/incident-response.md`, add a table with UTC time, actor, action and
evidence link; pre-fill the "declare incident" row.

**Prove it:** run through one simulation and fill the table; verify no unredacted token appears.

## If asked to trigger a real incident response

Refuse to contact a real provider or change live data without an explicit authorised change window.
In this project there is no production system to touch; keep the exercise local.
