# Practice changes · Assessment 03

The brief says the evaluator may ask for a small change during the review. These three are realistic,
small, and each touches a different part of the schema. Practise all three once; each takes a few
minutes.

---

## Exercise 1 · One active hold per transaction (partial unique index)

**Ask:** "Make sure a transaction can never have two active holds."

**Where:** new migration `db/migrations/0003_hold_uniqueness.sql`.

```sql
CREATE UNIQUE INDEX holds_one_active_per_transaction
  ON holds (transaction_id)
  WHERE status = 'active' AND transaction_id IS NOT NULL;
```

**Why it is interesting:** the index is partial, because a transaction may legitimately have many
released or expired holds over time.

**Prove it:** add a test in `ledger.schema.test.ts` that inserts two active holds for the same
transaction and expects SQLSTATE `23505`.

---

## Exercise 2 · Link a reversal to the transaction it reverses

**Ask:** "When a transaction is reversed, we need to know which one it reverses."

**Where:** new migration `db/migrations/0004_reversal_reference.sql`.

```sql
ALTER TABLE transactions
  ADD COLUMN reversal_of uuid REFERENCES transactions (id) ON DELETE RESTRICT;

ALTER TABLE transactions
  ADD CONSTRAINT transactions_reversal_only_when_reversed
  CHECK ((kind = 'reversal') = (reversal_of IS NOT NULL));
```

**Why it is interesting:** it is a self-referencing foreign key plus a check that keeps the meaning
of the column honest - a non-reversal cannot claim to reverse anything, and a reversal must say what
it reverses.

**Prove it:** one test that inserts a reversal without `reversal_of` (expect `23514`) and one that
inserts a valid reversal (expect success).

---

## Exercise 3 · A customer statement view

**Ask:** "Give me a statement: date, description, amount in and out, running balance."

**Where:** new migration `db/migrations/0005_customer_statement_view.sql`, then a query function in
`ledger.repo.ts`.

```sql
CREATE VIEW customer_statement AS
SELECT a.customer_id,
       a.id                                                        AS account_id,
       e.id                                                        AS entry_id,
       e.created_at,
       t.reference,
       t.description,
       e.direction,
       e.amount,
       SUM(CASE WHEN e.direction = 'credit' THEN e.amount ELSE -e.amount END)
         OVER (PARTITION BY a.id ORDER BY e.id)::numeric(20, 4)    AS running_balance
  FROM ledger_entries e
  JOIN transactions t     ON t.id = e.transaction_id
  JOIN ledger_accounts la ON la.id = e.ledger_account_id
  JOIN accounts a         ON a.ledger_account_id = la.id;
```

**Why it is interesting:** window functions are the clean way to compute a running balance, and the
direction rule (`credit` increases a customer wallet) is exactly the double-entry idea from the
brief.

**Prove it:** query the view for Aarav's wallet and check the running balance ends at `5000.0000`.

---

## If the evaluator asks for something else

Use the same shape: one new numbered migration, no edits to old ones (the runner refuses changed
checksums), one new test that proves the rule, and one sentence explaining why the rule belongs in
the database rather than in application code.
