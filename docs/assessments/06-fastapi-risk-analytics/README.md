# Assessment 06 · FastAPI risk analytics

**Objective (from the brief).** Build a FastAPI service around the Decimal-only calculation package,
add a risk scoring endpoint with explanations, and prove the HTTP contract with tests.

## What was built

A new package, `services/analytics/src/fincore_analytics`, that wraps `fincore_calc` without changing
its rules. All money and rates cross HTTP as strings; all arithmetic stays in `Decimal`.

| Module        | Responsibility                                                                    |
| ------------- | --------------------------------------------------------------------------------- |
| `app.py`      | `create_app()` factory, state wiring, health and readiness probes                 |
| `schemas.py`  | Pydantic v2 models; string-only money/rates, canonical four-place output          |
| `risk.py`     | Rule engine, score banding, human-readable reasons, in-memory last-N score store  |
| `errors.py`   | Stable error codes and handlers for `fincore_calc` exceptions and Pydantic errors |
| `routes.py`   | Calculation endpoints, risk endpoints, batch partial-failure handling             |
| `settings.py` | Environment-configurable thresholds, weights and limits with safe defaults        |

### API surface

| Method | Path                       | Purpose                                          |
| ------ | -------------------------- | ------------------------------------------------ |
| GET    | `/health`                  | Liveness                                         |
| GET    | `/ready`                   | Readiness plus the active thresholds and limits  |
| POST   | `/calculations/fee`        | Fee with floor and cap                           |
| POST   | `/calculations/interest`   | Simple (days) or compound (years) interest       |
| POST   | `/calculations/amortize`   | Level-payment schedule                           |
| POST   | `/risk/score`              | Score one set of caller-supplied signals         |
| POST   | `/risk/batch`              | Score many signals with per-item partial failure |
| GET    | `/risk/explain/{score_id}` | Retrieve a retained score and its explanation    |

## Design decisions

- **Strings only at the boundary.** A validator checks `isinstance(value, str)` before calling
  `parse_money` / `parse_rate`. JSON numbers (including integers) are rejected, so no client can
  accidentally send a binary float. The library still accepts `int` and `Decimal` for non-HTTP use.
- **Four places everywhere.** Money output uses `format_money`; rates are also limited to four
  places so an echoed rate is exactly the value used in the calculation.
- **Typed, stable errors.** `PrecisionError` → `PRECISION_ERROR`, `InvalidMoneyError` →
  `INVALID_MONEY`, `InvalidRateError` → `INVALID_RATE`, other `CalculationError` →
  `INVALID_CALCULATION`, Pydantic → `INVALID_REQUEST`. Pydantic retains the original exception in
  `ctx["error"]`, so validators do not have to translate it themselves.
- **Explainable rules, not ML.** Seven weighted rules run over caller-supplied signals. The response
  lists every triggered rule with a stable code, a sentence and its points. Scores are capped at
  100; bands are low (<30), medium (30–69) and high (≥70).
- **No clock, no provider.** The hour is a request field. There is no external fraud-data lookup and
  no trained model; the score is a deterministic heuristic.
- **Deterministic storage.** `ScoreStore` keeps the last N scores in process memory with a lock and
  hands out sequential IDs (`rs-000001`). It is not durable and is not shared across workers.
- **Partial batch failures.** Each item in `/risk/batch` is validated separately. A bad item becomes
  an `"error"` item with the normal error envelope; good items are still scored and stored. The HTTP
  status is 200 and `scored_count` / `failed_count` report the split.

## Rule weights (defaults)

| Rule                            | Trigger                             | Points  |
| ------------------------------- | ----------------------------------- | ------- |
| `AMOUNT_RATIO_HIGH` / `_MEDIUM` | ratio ≥ 2.5 / ≥ 1.5                 | 30 / 15 |
| `VELOCITY_HIGH` / `_MEDIUM`     | ≥ 8 / ≥ 4 transactions in last hour | 25 / 10 |
| `UNUSUAL_HOUR`                  | hour outside 22:00–06:00            | 10      |
| `NEW_DEVICE`                    | flag is true                        | 10      |
| `CROSS_BORDER`                  | flag is true                        | 10      |
| `PRIOR_DISPUTES`                | at least one prior dispute          | 15      |

All thresholds, weights, the retained history size and the batch limit are read from environment
variables prefixed `FINCORE_RISK_`. Defaults are safe; no secret is required. Details are in
[`docs/learn/06-risk-analytics-explained.md`](../../learn/06-risk-analytics-explained.md).

## Quick start

```bash
cd /Users/pankaj/baishnviProject
make python-install
cd services/analytics && .venv/bin/python -m pytest
```

`make python-install` installs FastAPI, Pydantic v2, uvicorn and the dev dependency httpx from
`services/analytics/pyproject.toml`. No pnpm command is needed for this assessment.

To run a real server:

```bash
cd /Users/pankaj/baishnviProject/services/analytics
.venv/bin/python -m uvicorn fincore_analytics.app:create_app --factory --reload --port 8100
```

## Acceptance-criteria mapping

| Criterion                        | Evidence                                                                           |
| -------------------------------- | ---------------------------------------------------------------------------------- |
| FastAPI app with required routes | `routes.py`, `app.py`, `DEMO.md` curl walkthrough                                  |
| Pydantic v2 string-only money    | `schemas.py` validators; float/int/precision/non-finite tests                      |
| Explainable risk score           | `risk.py`, low/medium/high tests, explain and summary test                         |
| Typed error mapping              | `errors.py`, 422 assertions with stable codes                                      |
| Configurable thresholds          | `settings.py`, `GET /ready`, environment override tests                            |
| Deterministic automated tests    | 40 new tests, 121 total; `TEST-REPORT.txt`                                         |
| Learner can explain and modify   | `REVIEW-QA.md`, `PRACTICE-CHANGES.md`, `docs/learn/06-risk-analytics-explained.md` |

## Known limitations

- Scores are deterministic heuristics, not machine learning or probabilities.
- Signals are supplied by the caller; there is no external data provider, no database and no clock.
- The score store is in-memory and per-process: it resets on restart and is not shared by workers.
- No authentication, authorisation, rate limiting or audit log is added here.
- Amounts are still unitless strings; a currency-carrying money type belongs to a later milestone.
