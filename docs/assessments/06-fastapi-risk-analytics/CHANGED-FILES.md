# Files added or changed by Assessment 06

## Python package

| File                                                   | Change                                                                             |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `services/analytics/pyproject.toml`                    | Added FastAPI, Pydantic v2 and uvicorn; httpx in the dev extra; kept pytest config |
| `services/analytics/src/fincore_analytics/__init__.py` | New public surface: `create_app`, `Settings`                                       |
| `services/analytics/src/fincore_analytics/app.py`      | New `create_app()` factory and app state wiring                                    |
| `services/analytics/src/fincore_analytics/schemas.py`  | New Pydantic v2 models; string-only money/rates; fixed-4 output                    |
| `services/analytics/src/fincore_analytics/risk.py`     | New rule engine, reasons, bands, summary and last-N score store                    |
| `services/analytics/src/fincore_analytics/errors.py`   | New stable error codes, handlers and normalisation helpers                         |
| `services/analytics/src/fincore_analytics/routes.py`   | New health, calculation, risk, batch and explain endpoints                         |
| `services/analytics/src/fincore_analytics/settings.py` | New `FINCORE_RISK_*` environment settings with safe defaults                       |

The existing `services/analytics/src/fincore_calc/**` package was **not modified**.

## Tests

| File                                                | Change                                                          |
| --------------------------------------------------- | --------------------------------------------------------------- |
| `services/analytics/tests/conftest.py`              | New `client` fixture: fresh app and empty score store per test  |
| `services/analytics/tests/test_app.py`              | New: health, ready defaults, env overrides, settings validation |
| `services/analytics/tests/test_calculations_api.py` | New: exact fee/interest/amortize outputs and input rejection    |
| `services/analytics/tests/test_risk_api.py`         | New: score bands, reasons, explain, batch, eviction, env config |

40 new tests were added; the 81 Assessment 05 tests remain untouched.

## Documentation (new)

| File                                                             | Purpose                                        |
| ---------------------------------------------------------------- | ---------------------------------------------- |
| `docs/learn/06-risk-analytics-explained.md`                      | Plain-language walkthrough of rules and errors |
| `docs/assessments/06-fastapi-risk-analytics/README.md`           | Scope, decisions, acceptance mapping           |
| `docs/assessments/06-fastapi-risk-analytics/CHANGED-FILES.md`    | This inventory                                 |
| `docs/assessments/06-fastapi-risk-analytics/DEMO.md`             | Live curl and TestClient walkthrough           |
| `docs/assessments/06-fastapi-risk-analytics/REVIEW-QA.md`        | Likely review questions and answers            |
| `docs/assessments/06-fastapi-risk-analytics/PRACTICE-CHANGES.md` | Small, testable exercises                      |
| `docs/assessments/06-fastapi-risk-analytics/TEST-REPORT.txt`     | Real pytest output with the command line       |

Root `README.md`, `Makefile`, `package.json`, `pnpm-lock.yaml`, `docs/assessments/README.md`,
`docs/learn/07-review-prep.md`, API and frontend files were not edited by this assessment.
