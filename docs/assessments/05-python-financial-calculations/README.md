# Assessment 05 · Python financial calculations

**Objective (from the brief).** Perform accurate financial calculations in Python using `Decimal`,
avoid floating-point errors, and prove the behaviour with automated tests.

## What was built

A standalone Python package, `services/analytics/src/fincore_calc`, with no web framework yet. It is
the calculation layer that Assessment 06 will expose through FastAPI.

| Module              | Responsibility                                                                 |
| ------------------- | ------------------------------------------------------------------------------ |
| `money.py`          | parse and round money; four decimal places and the database's upper bound      |
| `rates.py`          | shared rate and weight validation; floats are rejected at the boundary         |
| `fees.py`           | percentage fee with a floor and cap, returning a typed breakdown               |
| `interest.py`       | simple interest, compound projections and effective annual rate                |
| `amortization.py`   | level-payment schedules where the last instalment absorbs the rounding residue |
| `conversion.py`     | explicit exchange rates, cross rates and currency-code validation              |
| `allocation.py`     | largest-remainder splits that always add up to the original amount             |
| `reconciliation.py` | exact totals and tolerance-based ledger/provider comparison                    |
| `errors.py`         | typed exceptions, all derived from `CalculationError`                          |

## Design decisions

- **No float anywhere.** `Decimal(0.1)` is not exactly 0.1, so floats are rejected rather than
  converted. Callers pass strings, ints or `Decimal`.
- **One precision.** Four places, the same as the database. A five-place amount is rejected instead
  of silently rounded. Amounts at or above `10000000000000000` are rejected because the database
  domain rejects them too.
- **One rounding point.** Intermediate arithmetic uses `localcontext(prec=50)`; derived values are
  rounded with `ROUND_HALF_UP` once, when they become money again.
- **No residue.** In a fee split or allocation, the rounding difference is assigned to recipients
  explicitly. The parts always add up to the total.
- **Pure functions.** Every public function takes values and returns values. There is no global
  state, no clock and no database, so the tests are deterministic.

## Acceptance-criteria mapping

| Criterion                      | Evidence                                                                          |
| ------------------------------ | --------------------------------------------------------------------------------- |
| Decimal, not float             | `test_money.py`, `test_fees.py`, `test_interest.py` reject float input            |
| Correct financial results      | 81 tests including known-value cases for fees, interest, conversion and schedules |
| Edge cases handled             | zero amounts, five-place input, invalid rates, non-finite values, empty weights   |
| Runnable and documented        | `README.md` quick start, `DEMO.md`, `TEST-REPORT.txt`                             |
| Learner can explain and modify | `REVIEW-QA.md`, `PRACTICE-CHANGES.md`, `docs/learn/05-decimal-calculations.md`    |

## Quick start

```bash
cd /Users/pankaj/baishnviProject
make python-install
make test-python
```

## Known limitations

- This is a calculation library, not a service: no HTTP layer until Assessment 06.
- Exchange rates are passed in by the caller; there is no rate provider or caching.
- Interest uses whole years or whole days; day-count conventions such as ACT/ACT are not modelled.
- There is no money type in the Python package that carries a currency. The currency is validated
  by `ExchangeRate`, but a balance object with a currency field belongs to a later milestone.
