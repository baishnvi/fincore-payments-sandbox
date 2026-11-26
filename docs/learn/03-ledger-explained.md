# 03 · The ledger explained from zero

This is the page to read before demonstrating Assessment 03. It explains what double-entry
bookkeeping is, why the schema is shaped this way, and how to answer the obvious questions.

## 1. The one idea

Every movement of money is recorded **twice**: once as a debit and once as a credit, for the same
amount. That is why the sum of all debits in the system always equals the sum of all credits.

If a posting ever failed to balance, money would either appear from nowhere or vanish. The ledger
refuses to store such a posting.

## 2. A worked example (this is the demo data)

Aarav deposits ₹5,000 of simulated money into his wallet.

| Account           | Type      | Direction | Amount    |
| ----------------- | --------- | --------- | --------- |
| `CASH.SETTLEMENT` | asset     | debit     | 5000.0000 |
| `WALLET.AARAV`    | liability | credit    | 5000.0000 |

Why this way round:

- The platform **holds more cash** at the settlement bank: an asset increases with a debit.
- The platform **owes the customer more money**: a liability increases with a credit.

The customer's spendable balance is therefore `credits − debits` on their wallet account:

```sql
SELECT credit_total - debit_total FROM account_balances WHERE code = 'WALLET.AARAV';
-- 5000.0000
```

`net_debit` in the view is `debits − credits`, which is asset-normal. For a liability wallet it is
negative; that is expected and is not a bug.

## 3. Why each design decision exists

### Money is `NUMERIC`, not `float`

`0.1 + 0.2` in floating point is `0.30000000000000004`. A ledger that does that is wrong, quietly.
The database stores `NUMERIC`, and the application stores exact integer units of 1/10,000.

The `positive_money` domain also rejects amounts with more than four decimal places:

```sql
INSERT INTO transactions (reference, kind, amount, currency)
VALUES ('TX-PRECISION', 'transfer', 10.00005, 'INR');
-- ERROR: value for domain positive_money violates check constraint
```

A `NUMERIC(20,4)` column would have silently rounded that to `10.0001`. Rejecting it is the point:
the caller has a bug, and hiding it would corrupt reconciliation later.

### Currency cannot drift

An entry belongs to a transaction and to a ledger account, and all three must agree on currency.
Instead of a trigger checking three tables, the schema uses **composite foreign keys**:

```sql
FOREIGN KEY (ledger_account_id, currency) REFERENCES ledger_accounts (id, currency)
FOREIGN KEY (transaction_id, currency)    REFERENCES transactions (id, currency)
```

A USD account therefore cannot be posted against an INR transaction. The rule is one line of DDL,
enforced for every writer, with no application code involved.

### Ledger entries are append-only

```sql
CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
```

Mistakes are fixed by posting a **reversal**, not by editing history. This is what makes an audit
possible: the past never changes. In a deployed environment the application role is also denied
`UPDATE`/`DELETE` on the table, so the guarantee does not depend on a trigger staying enabled.

### The balance check is deferred

A posting is written as two `INSERT` statements. If the balance were checked after the first
statement, every correct posting would fail. The constraint trigger is therefore
`DEFERRABLE INITIALLY DEFERRED`: it runs once at `COMMIT`, when both lines exist.

```sql
CREATE CONSTRAINT TRIGGER ledger_entries_balanced
  AFTER INSERT OR UPDATE OR DELETE ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION assert_transaction_balanced();
```

The test `defers the balance check until COMMIT` proves both halves: inside the transaction the two
rows exist with no error, and at `COMMIT` the unbalanced posting is rejected.

### Holds are not ledger entries

A hold reserves spending power while a payment is authorised. No money has moved, so no ledger entry
exists yet. `holds` therefore sits beside the ledger, and available balance is:

```
available = (credits − debits) − active holds
```

If holds were written into the ledger, the books would show money that has not moved, and
reconciliation against the provider would never match.

### The state machine lives in the database

`pending → posted → settled → reversed` (with `pending → failed` allowed). Illegal jumps such as
`pending → settled` raise `INVALID_STATUS_TRANSITION`, and a transaction cannot be reopened.
Application code can only move a transaction along a legal edge, even if a future developer forgets
the rule.

## 4. The three read models

| Object                             | Question it answers                                                             |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| `account_balances` view            | What is each account's debit total, credit total and signed balance?            |
| `ledger_invariant_violations` view | Is any posted transaction unbalanced or missing a side? Should always be empty. |
| `getTrialBalance()`                | Do total debits equal total credits, per currency, across the whole platform?   |

## 5. What the evaluator may ask

- **"Where is the rule enforced?"** In `db/migrations/0002_ledger_guards.sql`, not in the
  application. Show the trigger and the test that attempts to break it.
- **"Why not an ORM?"** The ledger is the product. Hand-written SQL is reviewable, and an ORM would
  still not enforce cross-row invariants. The query layer is still typed and centralised in
  `lib/db.ts`.
- **"What happens on a retry?"** Duplicate posting protection arrives with idempotency keys in
  Assessment 07; Assessment 03 already guarantees that a partial posting cannot commit at all.
- **"How do you know the books are balanced?"** `ledger_invariant_violations` is empty, the trial
  balance is equal, and both are asserted in tests on every run.
