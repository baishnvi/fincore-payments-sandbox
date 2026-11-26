# Assessment 03 · Double-entry ledger database

**Objective (from the brief).** Design accounts, ledger entries, transactions, holds, settlements
and audit tables. Enforce immutable ledger entries, valid references, appropriate precision and
database constraints.

## What was built

A PostgreSQL schema that is the system of record for money, plus a typed read model and a test
suite that tries to break every rule.

| Area              | Implementation                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------- |
| Accounts          | `customers`, `ledger_accounts` (chart of accounts), `accounts` (customer wallets)                   |
| Ledger            | `transactions`, `ledger_entries`                                                                    |
| Reserving money   | `holds`                                                                                             |
| Provider money    | `settlements`                                                                                       |
| Audit             | `audit_log`                                                                                         |
| Money precision   | `positive_money` / `non_negative_money` domains: `NUMERIC`, max 4 decimals, over-precision rejected |
| Valid references  | Foreign keys, plus composite `(id, currency)` keys so currency cannot drift                         |
| Immutability      | `forbid_mutation()` trigger on `ledger_entries` and `audit_log`                                     |
| Balance invariant | Deferred constraint trigger `assert_transaction_balanced()`                                         |
| Lifecycle         | `enforce_transaction_status_transition()` trigger                                                   |
| Read models       | `account_balances` view, `ledger_invariant_violations` view, `getTrialBalance()`                    |

## Why these choices

The full explanation, with worked numbers, is in
[`docs/learn/03-ledger-explained.md`](../../learn/03-ledger-explained.md). In short:

- **The database enforces the rules.** Any writer - service, migration, or a person at a `psql`
  prompt - is held to the same standard, so a bug in one service cannot corrupt the books.
- **The balance check is deferred** so a two-line posting can be written as two statements and
  validated once at `COMMIT`.
- **Reversals, not edits.** Ledger rows and audit rows are append-only.
- **Holds are outside the ledger**, because a reservation is not a movement of money.

## Acceptance-criteria mapping

| Criterion                                                       | Evidence                                                                                                                          |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Can be run from documented setup                                | `README.md` quick start; `make db-create && make db-migrate && make db-seed`                                                      |
| Business behaviour enforced by the backend, not the interface   | Rules are in SQL triggers, constraints and domains; no UI exists yet                                                              |
| Automated tests pass and results are included                   | `TEST-REPORT.txt`: 22 database tests + 13 money tests, all passing                                                                |
| Invalid input and failure conditions handled with useful errors | Stable error prefixes `UNBALANCED_TRANSACTION`, `IMMUTABLE_TABLE`, `INVALID_STATUS_TRANSITION`; tests assert SQLSTATE and message |
| Learner can explain and modify during review                    | `REVIEW-QA.md`, `PRACTICE-CHANGES.md`, `DEMO.md`                                                                                  |

## How to verify in one minute

```bash
make db-reset && make db-seed
psql "$DATABASE_URL" -c "SELECT code, debit_total, credit_total FROM account_balances ORDER BY code;"
psql "$DATABASE_URL" -c "SELECT count(*) FROM ledger_invariant_violations;"   -- 0
make test-api
```

## Known limitations (honest list)

- This assessment remains database-first: HTTP posting, idempotency and notifications are added in
  Assessments 02, 07 and 08 as new migrations and modules. Applied migrations 0001-0003 have never
  been edited.
- The database does not atomically enforce a cross-row hold check on its own. Assessment 07 adds a
  deferred overdraft guard and reads spendable money from `account_available_balances` under row
  locks; a plain `SELECT` cannot serialize two concurrent spenders.
- Corrections are new rows (reversals), never updates to posted entries.
- There is no `git` history: the project is built locally by request, which affects the evidence
  for Assessment 10 only.
