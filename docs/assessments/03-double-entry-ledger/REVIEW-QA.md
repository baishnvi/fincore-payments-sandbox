# Review questions · Assessment 03

Answers are written the way they should be spoken: short, concrete, pointing at a file.

**1. What is double-entry bookkeeping, in one sentence?**
Every movement of money is recorded twice - a debit and an equal credit - so total debits always
equal total credits, and money can never appear or disappear.

**2. Where is that rule enforced?**
In the database: `assert_transaction_balanced()`, attached as a `DEFERRABLE INITIALLY DEFERRED`
constraint trigger in `db/migrations/0002_ledger_guards.sql`. The application never gets the chance
to save an unbalanced posting.

**3. Why deferred?**
A posting is written as two `INSERT` statements. Checking after each row would reject every correct
posting. Deferring to `COMMIT` lets both lines exist before the check runs.

**4. What happens if a caller tries to edit a ledger entry?**
`forbid_mutation()` raises `IMMUTABLE_TABLE`. Mistakes are fixed with a reversing posting, which
keeps history auditable. In deployment the application role is also denied `UPDATE`/`DELETE`.

**5. Why `NUMERIC` and not `float`?**
Floating point cannot represent decimal money exactly (`0.1 + 0.2` is not `0.3`). `NUMERIC` is
exact. In application code money is integer units of 1/10,000 (`packages/shared/src/money.ts`).

**6. What stops an amount with five decimal places?**
The `positive_money` domain checks `scale(VALUE) <= 4`. A `NUMERIC(20,4)` column would round
silently; the domain raises an error instead.

**7. How do you know an entry and its transaction use the same currency?**
Composite foreign keys: `(transaction_id, currency)` references `transactions (id, currency)`, and
`(ledger_account_id, currency)` references `ledger_accounts (id, currency)`. Currency cannot drift,
and no trigger is needed.

**8. Why are holds a separate table?**
A hold reserves spending power but no money has moved, so there is no ledger entry yet. Writing it
to the ledger would show money that does not exist and break provider reconciliation.

**9. How is available balance calculated?**
`(credits - debits) - active holds`, computed in `getWalletBalance()` in
`services/api/src/modules/ledger/ledger.repo.ts`.

**10. What are the legal transaction states?**
`pending → posted | failed`, `posted → settled | reversed | failed`, `settled → reversed`. Enforced
by `enforce_transaction_status_transition()`; a posted transaction cannot be reopened.

**11. How would you prove the whole ledger is consistent?**
`ledger_invariant_violations` must be empty (no unbalanced or single-sided posted transaction), and
`getTrialBalance()` must show total debits equal to total credits per currency. Both are asserted
in tests.

**12. Why no ORM?**
The ledger is the product: hand-written SQL is reviewable and the cross-row invariants are enforced
by the database anyway. Database access is still centralised and typed in `lib/db.ts`.

**13. What is missing here that later assessments add?**
Idempotency keys and the transfer engine (07), the HTTP API and error envelope (02), authentication
and RBAC (04), reconciliation and webhooks (08), and provider settlement matching (08, 12).

**14. How would you change the ledger to support a new currency?**
Nothing structural: `currency_code` already accepts any ISO-4217 code, and the composite keys keep
amounts and accounts consistent. Add ledger accounts and accounts in that currency, then post.

**15. If a transaction were found to be wrong in production, what would you do?**
Post a reversal transaction that mirrors the original, reference the original in the reversal's
metadata, and let the audit trail explain why. Never update the original rows.
