# 06 · Risk analytics explained

## 1. What “risk score” means here

A risk score is a **number that summarises signals supplied by the caller**. It is not a probability,
not a trained model, and not a decision to block a transaction. In this assessment it is a
deterministic rule engine: the same input and settings always produce the same score and the same
explanation.

> Honest boundary: there is no machine learning, no external fraud-data provider, and no server
> clock. The caller sends the hour and the velocity; the service does not go looking for them.

## 2. The features

| Signal                     | Rule                                        | Points  |
| -------------------------- | ------------------------------------------- | ------- |
| `amount / average_balance` | ≥ 2.5× (high) or ≥ 1.5× (medium)            | 30 / 15 |
| `velocity_last_hour`       | ≥ 8 (high) or ≥ 4 (medium)                  | 25 / 10 |
| `hour` (0–23, caller UTC)  | outside 22:00–06:00 (window wraps midnight) | 10      |
| `new_device`               | true                                        | 10      |
| `cross_border`             | true                                        | 10      |
| `prior_disputes`           | ≥ 1                                         | 15      |

Only one amount rule and one velocity rule can fire: the high branch wins and the medium branch is
skipped. Scores are clamped to 0–100. Bands are `low` below 30, `medium` from 30 to 69, and `high`
from 70. All thresholds and weights are environment-configurable with `FINCORE_RISK_` prefixes.

## 3. A worked example

Request signals: amount `5000.0000`, average balance `1000.0000`, 10 transactions in the last hour,
hour 23, cross-border flag set, 2 prior disputes.

```
ratio = 5000.0000 / 1000.0000 = 5.0000

AMOUNT_RATIO_HIGH   5.0000x ≥ 2.5000x   +30
VELOCITY_HIGH       10 ≥ 8              +25
UNUSUAL_HOUR        23 outside 22–06    +10
CROSS_BORDER        true                +10
PRIOR_DISPUTES      2                   +15
                                        ---
                    score               90   -> high
```

The response lists each of those rules with a stable `code`, a sentence in `detail`, the configured
`weight` as a four-place string, and the `points` actually added. `sum(points) == score` (before the
100-point cap). A reviewer can read the response and reconstruct the number without seeing the code.

## 4. Money and rates never become floats

```
JSON "100.0000"  (string)
   │  Pydantic before-validator: isinstance(value, str)?
   ▼
fincore_calc.parse_money -> Decimal("100.0000")
   │  Decimal arithmetic, prec=50 for ratios and derived values
   ▼
format_money / format(".4f") -> JSON "100.0000" (string)
```

A JSON number such as `100` or `10.5` is rejected with `INVALID_MONEY`; a five-place string gets
`PRECISION_ERROR`; `NaN` and `Infinity` get `INVALID_MONEY`. Rates use the same idea through
`parse_rate` and are also limited to four places so they can be echoed without changing their
meaning. Python floats do not appear in any calculation path.

## 5. Why an explain endpoint needs storage

`POST /risk/score` returns a `score_id` like `rs-000001`. `GET /risk/explain/{score_id}` returns the
same score plus a one-sentence summary assembled from the triggered reasons:

```
score 90/100 (high): amount 5000.0000 is 5.0000x the average balance 1000.0000
(high threshold 2.5000x) (+30); 10 transactions in the last hour (high threshold 8)
(+25); hour 23 is outside the normal window 22:00-06:00 (+10); ...
```

`ScoreStore` keeps only the last `FINCORE_RISK_HISTORY_SIZE` scores (default 50). It is process-local
memory with a lock: it resets on restart and is not shared between workers. IDs are sequential so
tests and demos are reproducible. No database, no cache, no clock.

## 6. Stable errors

All errors use one envelope: `{"error": {"code": ..., "message": ..., "field": ...}}`.

| Code                  | Meaning                                          |
| --------------------- | ------------------------------------------------ |
| `INVALID_REQUEST`     | Pydantic-level problem (missing field, bad type) |
| `INVALID_MONEY`       | non-string, non-finite or negative money         |
| `PRECISION_ERROR`     | more than four decimal places                    |
| `INVALID_RATE`        | non-string, non-finite or out-of-range rate      |
| `INVALID_CALCULATION` | calculation-layer rule violation                 |
| `SCORE_NOT_FOUND`     | unknown or evicted `score_id` (404)              |
| `BATCH_TOO_LARGE`     | more than `FINCORE_RISK_BATCH_MAX_ITEMS` items   |

The validator re-raises `fincore_calc` exceptions. Pydantic keeps the original exception in
`ctx["error"]`, so the handler can recover the precise code instead of flattening everything to
“invalid input”.

## 7. Batch semantics

`POST /risk/batch` accepts a list of raw items. Each item is validated and scored independently:

- valid items are scored, stored and get `"status": "ok"` with a `score`;
- invalid items get `"status": "error"` with the same error envelope as a single request;
- HTTP status stays 200 because the batch as a whole was processed;
- `scored_count` and `failed_count` summarise the outcome; only successful items consume a
  `score_id`.

That means one bad item cannot corrupt the others, which is the behaviour documented in the
assessment README and asserted in the tests.

## 8. What the tests prove

The Python suite has 121 tests: the original 81 from Assessment 05 plus 40 new HTTP tests. They cover
health/readiness, exact fee/interest/amortization strings, float and integer rejection, over-precision,
non-finite values, low/medium/high scores, reason weights, explain and 404, environment overrides,
history eviction, batch limits and partial failures. There is no wall-clock or network dependency in
the new tests; `TestClient` runs in-process.

## 9. What is deliberately absent

Authentication, rate limiting, durable score storage, currency-aware money, external enrichment,
model training and real-time signals from a data provider. Those are product decisions for later
milestones; adding them here would make the scoring hard to explain in a review.
