# Practice changes · Assessment 06

Each exercise is small enough to finish in a review session. Run
`cd services/analytics && .venv/bin/python -m pytest` after each one.

## 1. Add a “many disputes” rule

**Edit** `settings.py` (new `weight_many_disputes`, default `"5"`, read from
`FINCORE_RISK_WEIGHT_MANY_DISPUTES`), then `risk.py`: after the `PRIOR_DISPUTES` rule, add a rule
with code `MANY_DISPUTES` when `prior_disputes >= 3`. Keep the weight a whole-number `Decimal` and
add it to `RuleHit`, so `points` still sums to the score.

**Verify** add a test in `test_risk_api.py`: the existing high scenario with `prior_disputes=3`
should score 95 instead of 90 and list `MANY_DISPUTES` last. The 2-dispute scenario must stay at 90.

**Watch out** do not use `int` for the weight in settings: the rest of the engine sums `Decimal`
values, and mixing types would fail in a review.

## 2. Change band thresholds through the environment

**Edit** `tests/test_app.py` only: build `Settings.from_env({"FINCORE_RISK_BAND_MEDIUM_MIN": "10",
"FINCORE_RISK_BAND_HIGH_MIN": "20"})`, create an app with it, and score the “hour 23 only” payload
(score 10). It should now be `medium`. Also assert `GET /ready` still shows the rule version.

**Verify** the whole suite; the default-band tests must remain unchanged because each test gets its
own app instance.

**Watch out** `Settings.from_env` rejects `medium >= high`. Keep `10 < 20`.

## 3. Expose an exact allocation endpoint

**Edit** `schemas.py` (add `AllocateRequest` with `amount: str` and `weights: list[str]`, plus an
`AllocateResponse` with fixed-four `parts`), and `routes.py` (call `fincore_calc.allocate` after
`parse_money(amount)` and `parse_number(weight)` for each weight). Do not change `fincore_calc`.

**Verify** add a test that splitting `0.0100` three ways returns `["0.0034", "0.0033", "0.0033"]`
and that the parts sum to `0.0100`.

**Watch out** the schema validator must reject JSON numbers for weights too, and every response
value must be a string with four places.

## 4. Tighten retention

**Edit** `tests/test_risk_api.py`: add a case using `FINCORE_RISK_HISTORY_SIZE=1` that posts two
scores and asserts the first `score_id` is now a 404 while the second is retrievable.

**Verify** all tests; the existing size-2 eviction test should still pass.

**Watch out** the store prunes after saving, so a capacity of 1 keeps exactly the newest score.

## 5. Reject over-precise rates explicitly

**Edit** `tests/test_calculations_api.py`: add a case posting `percentage: "0.02912"` and expect
HTTP 422 with `code == "INVALID_RATE"` and `field == "percentage"`.

**Verify** the whole suite. Optionally try the same value through `fincore_calc.parse_rate` in a
REPL and note that the _library_ accepts it: the four-place limit is an API decision enforced in
`rate_string()`.

**Watch out** do not “fix” this by rounding the input; the response echoes the rate, so rounding
would change what the caller thinks was calculated.
