# Demo script · Assessment 03

Total time: about four minutes. Every command below is copy-pasteable.

```bash
cd /Users/pankaj/baishnviProject
export DATABASE_URL="postgres://pankaj@127.0.0.1:5432/fincore_dev"
```

## 1. Build the database from nothing

```bash
make db-reset
make db-seed
```

Expected: two migrations applied (`0001_core_schema`, `0002_ledger_guards`), then
`seed data loaded`. This proves the schema is reproducible from versioned SQL.

## 2. Show the books are balanced

```bash
psql "$DATABASE_URL" -c "SELECT code, type, debit_total, credit_total FROM account_balances ORDER BY code;"
```

Expected:

```
      code       |   type    | debit_total | credit_total
-----------------+-----------+-------------+--------------
 CASH.SETTLEMENT | asset     |   7500.0000 |       0.0000
 REVENUE.FEES    | revenue   |      0.0000 |       0.0000
 WALLET.AARAV    | liability |      0.0000 |    5000.0000
 WALLET.MEERA    | liability |      0.0000 |    2500.0000
```

Say: "Assets 7,500 = liabilities 7,500. Aarav's spendable balance is credits minus debits."

```bash
psql "$DATABASE_URL" -c "SELECT count(*) AS violations FROM ledger_invariant_violations;"
```

Expected: `0`.

## 3. Show a posting

```bash
psql "$DATABASE_URL" -c "
SELECT t.reference, e.direction, la.code, e.amount
  FROM ledger_entries e
  JOIN transactions t ON t.id = e.transaction_id
  JOIN ledger_accounts la ON la.id = e.ledger_account_id
 ORDER BY e.id;"
```

Expected: every transaction appears exactly twice, once debit and once credit, same amount.

## 4. Try to break it (the important part)

### 4a. Unbalanced posting

```bash
psql "$DATABASE_URL" -c "
INSERT INTO transactions (id, reference, kind, amount, currency)
VALUES ('90000000-0000-4000-8000-000000000001', 'DEMO-UNBALANCED', 'transfer', 100, 'INR');"

psql "$DATABASE_URL" -c "
INSERT INTO ledger_entries (transaction_id, ledger_account_id, direction, amount, currency) VALUES
  ('90000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000011', 'debit',  100.0000, 'INR'),
  ('90000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000011', 'credit',  99.9999, 'INR');"
```

Expected: `ERROR: UNBALANCED_TRANSACTION: transaction ... has debits 100.0000 and credits 99.9999`
and **nothing is stored**. Clean up:

```bash
psql "$DATABASE_URL" -c "DELETE FROM transactions WHERE reference = 'DEMO-UNBALANCED';"
```

### 4b. Editing history

```bash
psql "$DATABASE_URL" -c "UPDATE ledger_entries SET amount = 1 WHERE amount = 5000.0000;"
```

Expected: `ERROR: IMMUTABLE_TABLE: ledger_entries is append-only, UPDATE is not allowed`.

### 4c. Illegal state jump

```bash
psql "$DATABASE_URL" -c "
INSERT INTO transactions (reference, kind, amount, currency)
VALUES ('DEMO-STATE', 'transfer', 100, 'INR');"

psql "$DATABASE_URL" -c "
UPDATE transactions SET status = 'settled', posted_at = now() WHERE reference = 'DEMO-STATE';"
```

Expected: `ERROR: INVALID_STATUS_TRANSITION: pending -> settled`. A transaction must be posted
before it can settle.

```bash
psql "$DATABASE_URL" -c "
UPDATE transactions SET status = 'pending', posted_at = NULL WHERE reference = 'SEED-DEPOSIT-AARAV';"
```

Expected: `ERROR: INVALID_STATUS_TRANSITION: posted -> pending` - a posted transaction cannot be
reopened. Clean up with:

```bash
psql "$DATABASE_URL" -c "DELETE FROM transactions WHERE reference = 'DEMO-STATE';"
```

### 4d. Over-precise money

```bash
psql "$DATABASE_URL" -c "
INSERT INTO transactions (reference, kind, amount, currency)
VALUES ('DEMO-PRECISION', 'transfer', 10.00005, 'INR');"
```

Expected: `ERROR: value for domain positive_money violates check constraint "positive_money_check"`.
The amount is rejected, not silently rounded.

## 5. Prove it with tests

```bash
make test-api
```

Expected: `22 passed`. Open `src/modules/ledger/ledger.schema.test.ts` and show that each test
states one rule from the brief.

## 6. One-sentence summary to close

"Money rules are enforced by PostgreSQL itself - precision, references, immutability, balance and
lifecycle - and the test suite proves each guarantee by trying to violate it with raw SQL."
