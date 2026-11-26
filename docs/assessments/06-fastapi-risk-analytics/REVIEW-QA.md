# Review questions · Assessment 06

**1. Why are money and rates JSON strings instead of JSON numbers?**
JSON numbers are decoded by most clients into binary floats, and `Decimal(0.1)` is not exactly 0.1.
A string preserves the exact decimal text the caller meant. Our validators call `parse_money` /
`parse_rate` on that string and reject any JSON number, including an integer, so every client sees
one contract.

**2. Does rejecting an integer break the calculation library?**
No. `fincore_calc` still accepts `str`, `int` and `Decimal`. Only the HTTP layer narrows the type to
`str` to keep clients consistent and to make float rejection unambiguous.

**3. How do you reject a float in Pydantic v2?**
A `@field_validator(..., mode="before")` checks `isinstance(value, str)` and raises
`InvalidMoneyError` / `InvalidRateError` otherwise. The model config also sets `strict=True`, so an
integer cannot be coerced into a string silently.

**4. What does `PRECISION_ERROR` mean in an HTTP response?**
The string had more than four decimal places. `parse_money` raises `PrecisionError`, which
`errors.py` maps to `PRECISION_ERROR` with HTTP 422 and the offending field name. We reject rather
than round, matching the database's `NUMERIC(p, 4)` domain.

**5. How does the handler keep the precise error code through Pydantic?**
Pydantic wraps our `CalculationError` in a `ValidationError` but stores the original exception in
`ctx["error"]`. `problem_from_validation()` reads it and maps it with `code_for()`. Without that,
every bad field would collapse to a generic `INVALID_REQUEST`.

**6. Is this machine learning?**
No. It is seven weighted if/then rules over caller-supplied signals. There is no training data, no
model file, no inference library and no probability output. The number is a reviewable heuristic,
which is why every point is traceable to a named reason.

**7. Where do velocity and hour come from?**
The caller supplies them in the request. The service does not query a database or read the system
clock. That keeps tests deterministic and makes it clear which upstream system owns each signal.

**8. Why cap the score at 100?**
All weights together can exceed 100 if thresholds are configured aggressively. `min(100, total)`
keeps the public contract “0–100” intact. With defaults, the highest reachable score is exactly 100
(30 + 25 + 10 + 10 + 10 + 15 = 100).

**9. How are bands chosen?**
Score ≥ 70 is `high`, ≥ 30 is `medium`, otherwise `low`. Both cutoffs are environment variables
(`FINCORE_RISK_BAND_MEDIUM_MIN`, `FINCORE_RISK_BAND_HIGH_MIN`) and are validated so
`0 <= medium < high <= 100`.

**10. Why can an amount rule not fire twice?**
The high branch is checked first and the medium branch is an `elif`. A ratio of 5× is reported once as
`AMOUNT_RATIO_HIGH`, not as both rules; the same applies to velocity. That keeps `sum(points)` equal
to the score and makes the explanation easier to read.

**11. What does the explain endpoint return?**
The stored `RiskScoreResponse` plus a sentence assembled from the same reasons. It never recomputes
from the original request, so it cannot disagree with the score it explains.

**12. Is the score store durable?**
No. `ScoreStore` is a locked in-memory dict holding the last `FINCORE_RISK_HISTORY_SIZE` scores
(default 50). It resets on restart and is not shared across workers. IDs are sequential per process
(`rs-000001`, …), which is useful for tests. A production service would write to durable storage.

**13. What happens when an old score is evicted?**
`GET /risk/explain/{score_id}` returns HTTP 404 with `SCORE_NOT_FOUND`. The test suite covers this by
setting the history size to 2 and posting three scores.

**14. How does batch partial failure work?**
`items` is a list of raw objects. Each is validated with `RiskSignalsRequest.model_validate` inside
its own `try`. A bad item becomes an `"error"` entry carrying the normal error envelope; good items
are scored, stored and marked `"ok"`. The overall response is HTTP 200 with `scored_count` and
`failed_count`, and only successful items consume a `score_id`.

**15. Why not let Pydantic validate the whole batch at once?**
Because `items: list[RiskSignalsRequest]` would fail the entire request on the first invalid item.
Partial failure is an explicit product decision here, documented in the README and asserted in the
batch test.

**16. Why is `hour` a number while money is a string?**
Hour, velocity, dispute counts and flags are integers or booleans in JSON and have no precision
problem. Pydantic's strict mode rejects floats and booleans where an integer is expected.

**17. Why limit rates to four decimal places in the API?**
`fincore_calc.parse_rate` accepts more places, but the response echoes the rate as a fixed four-place
string. Accepting `0.00001` and echoing `0.0000` would misrepresent what was used. Rejecting it is
safer; the library remains available for callers that need finer internal rates.

**18. How do you run the app, and why `--factory`?**
`create_app()` is a factory rather than a module-level `app` object, so each test can get a fresh
store. Uvicorn needs `--factory`:
`python -m uvicorn fincore_analytics.app:create_app --factory --port 8100`.

**19. What is deliberately absent?**
Authentication, rate limiting, durable storage, external data providers, currency-aware money and
model training. Those are later product decisions, not bugs in this assessment.

**20. How many tests were added and what do they prove?**
40 new HTTP tests on top of the original 81 (121 total). They check exact output strings, every
rejection path, all three bands, reason weights, explain/404, environment overrides, history
eviction, batch limits and partial failures. No test depends on the clock or network.
