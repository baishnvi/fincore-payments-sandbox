# Files added or changed by Assessment 05

## Python package (new)

| File                                                    | Purpose                                           |
| ------------------------------------------------------- | ------------------------------------------------- |
| `services/analytics/pyproject.toml`                     | Package metadata, pytest configuration, dev extra |
| `services/analytics/src/fincore_calc/__init__.py`       | Public API                                        |
| `services/analytics/src/fincore_calc/errors.py`         | Typed exceptions                                  |
| `services/analytics/src/fincore_calc/money.py`          | Money parsing, precision and rounding             |
| `services/analytics/src/fincore_calc/rates.py`          | Rate and weight validation                        |
| `services/analytics/src/fincore_calc/fees.py`           | Fee calculation with floor and cap                |
| `services/analytics/src/fincore_calc/interest.py`       | Simple and compound interest                      |
| `services/analytics/src/fincore_calc/amortization.py`   | Loan instalment schedules                         |
| `services/analytics/src/fincore_calc/conversion.py`     | Currency conversion and cross rates               |
| `services/analytics/src/fincore_calc/allocation.py`     | Exact proportional splits                         |
| `services/analytics/src/fincore_calc/reconciliation.py` | Exact totals and tolerance comparison             |

## Tests (new)

| File                                              | Purpose                                      |
| ------------------------------------------------- | -------------------------------------------- |
| `services/analytics/tests/test_money.py`          | 19 tests: precision, bounds, rounding        |
| `services/analytics/tests/test_fees.py`           | 14 tests: percentage, floor, cap, boundaries |
| `services/analytics/tests/test_interest.py`       | 13 tests: simple, compound, effective rate   |
| `services/analytics/tests/test_amortization.py`   | 9 tests: schedule invariants                 |
| `services/analytics/tests/test_conversion.py`     | 11 tests: conversion and cross rates         |
| `services/analytics/tests/test_allocation.py`     | 9 tests: exact splits                        |
| `services/analytics/tests/test_reconciliation.py` | 6 tests: exact totals and tolerance          |

## Tooling and documentation

| File                                    | Change                                                                        |
| --------------------------------------- | ----------------------------------------------------------------------------- |
| `Makefile`                              | Added `install`, `python-install`, `test-python`; `test` now runs both suites |
| `.gitignore`                            | Ignore virtualenvs, caches and local environment files                        |
| `README.md`                             | Mentions the Python layer and the updated commands                            |
| `docs/assessments/README.md`            | Marks Assessment 05 complete                                                  |
| `docs/learn/01-architecture-tour.md`    | Adds the Python package to the current state                                  |
| `docs/learn/05-decimal-calculations.md` | New explanation                                                               |
| `docs/learn/07-review-prep.md`          | Adds Assessment 05 to the readiness table                                     |
