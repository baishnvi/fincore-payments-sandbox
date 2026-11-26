# Practice changes · Assessment 05

## Exercise 1 · Change the fee floor

**Ask:** "Make the minimum fee 0.25 instead of 0.10."

**Where:** the caller constructs `FeeRule(percentage=..., minimum=Decimal("0.25"))`. No library code
changes.

**Prove it:** update the expectation in `test_fees.py::test_minimum_fee_applies_to_small_amounts` and
run `make test-python`.

## Exercise 2 · Add banker's rounding as an option

**Ask:** "Support `ROUND_HALF_EVEN` for a partner who requires it."

**Where:** add a `rounding` argument to `round_money()` in `src/fincore_calc/money.py`, defaulting to
`ROUND_HALF_UP`, and pass it from `calculate_fee`.

**Prove it:** a test that `round_money(Decimal("0.00005"), rounding=ROUND_HALF_EVEN)` returns
`0.0000` while the default still returns `0.0001`.

## Exercise 3 · Change the amortization basis to 360 days

**Ask:** "Use a 360-day year for monthly interest."

**Where:** `src/fincore_calc/amortization.py`, replace `rate / Decimal(12)` with
`rate * Decimal(30) / Decimal(360)`.

**Prove it:** the schedule still ends at zero and `total_paid == principal + total_interest`; add that
as a test before changing the formula.

## Exercise 4 · Add a new calculation

**Ask:** "Add a late-payment penalty of 1.5% per month with a 5.00 cap."

**Where:** a new `src/fincore_calc/penalties.py` following the shape of `fees.py`, exported from
`__init__.py`, with its own `tests/test_penalties.py`.

**Prove it:** `make test-python` passes with the new cases, including a zero-amount case.

## Exercise 5 · Surface a calculation through HTTP

**Ask:** "Expose the fee calculation as `POST /calculate/fee`."

**Where:** Assessment 06 adds FastAPI in `services/analytics/src/fincore_analytics/`. The route should
validate strings with Pydantic and call `calculate_fee`. No calculation rule moves into the route.

**Prove it:** an HTTP test that posts `{"amount": "10.00", "percentage": "0.029"}` and receives
`{"applied_fee": "0.2900", "net": "9.7100"}`.
