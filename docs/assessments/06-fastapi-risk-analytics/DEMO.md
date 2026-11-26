# Demo script · Assessment 06

## 0. Install and prove the suite

```bash
cd /Users/pankaj/baishnviProject
make python-install
cd services/analytics && .venv/bin/python -m pytest
```

Expected: `121 passed` (81 calculation tests from Assessment 05 plus 40 new HTTP tests).

## 1. Start the service

```bash
cd /Users/pankaj/baishnviProject/services/analytics
.venv/bin/python -m uvicorn fincore_analytics.app:create_app --factory --reload --port 8100
```

`--factory` is required because the app is built by `create_app()`. Keep this terminal open;
use another one for the curl calls below.

## 2. Probes

```bash
curl -s http://127.0.0.1:8100/health
curl -s http://127.0.0.1:8100/ready
```

Expected:

```json
{"status":"ok","service":"fincore-analytics"}
{"status":"ready","service":"fincore-analytics","scoring":"deterministic-rules","rules_version":"rules-v1","history_size":50,"batch_max_items":100,"amount_ratio_medium":"1.5000","amount_ratio_high":"2.5000"}
```

Say: “Readiness shows the exact thresholds in force, so a reviewer can tell why a score changed.”

## 3. Calculations from the Assessment 05 library

```bash
curl -s -X POST http://127.0.0.1:8100/calculations/fee \
  -H 'content-type: application/json' \
  -d '{"amount":"100.0000","percentage":"0.029","minimum":"0.5000","maximum":"5.0000"}'
```

Expected: `{"gross":"100.0000","percentage_fee":"2.9000","applied_fee":"2.9000","net":"97.1000"}`.

```bash
curl -s -X POST http://127.0.0.1:8100/calculations/interest \
  -H 'content-type: application/json' \
  -d '{"principal":"1000.0000","annual_rate":"0.0500","mode":"simple","periods":365}'
```

Expected: `... "interest":"50.0000","balance":"1050.0000"`.

```bash
curl -s -X POST http://127.0.0.1:8100/calculations/interest \
  -H 'content-type: application/json' \
  -d '{"principal":"1000.0000","annual_rate":"0.1200","mode":"compound","periods":1,"compounds_per_year":12}'
```

Expected: `... "interest":"126.8250","balance":"1126.8250"`.

```bash
curl -s -X POST http://127.0.0.1:8100/calculations/amortize \
  -H 'content-type: application/json' \
  -d '{"principal":"1000.0000","annual_rate":"0.1200","months":3}'
```

Expected: payment `340.0221`, total interest `20.0664`, total paid `1020.0664`, three instalments
whose final balance is `"0.0000"`. The full exact payload is asserted in
`tests/test_calculations_api.py`.

## 4. Risk scoring: low, medium, high

```bash
curl -s -X POST http://127.0.0.1:8100/risk/score \
  -H 'content-type: application/json' \
  -d '{"amount":"100.0000","average_balance":"1000.0000","velocity_last_hour":1,"hour":12}'
```

Expected: `"score":0`, `"band":"low"`, `"reasons":[]`, `"amount_ratio":"0.1000"`,
`"score_id":"rs-000001"`.

```bash
curl -s -X POST http://127.0.0.1:8100/risk/score \
  -H 'content-type: application/json' \
  -d '{"amount":"2000.0000","average_balance":"1000.0000","velocity_last_hour":5,"hour":12,"new_device":true}'
```

Expected: `"score":35`, `"band":"medium"`, reason codes
`AMOUNT_RATIO_MEDIUM`, `VELOCITY_MEDIUM`, `NEW_DEVICE` with points 15 + 10 + 10.

```bash
curl -s -X POST http://127.0.0.1:8100/risk/score \
  -H 'content-type: application/json' \
  -d '{"amount":"5000.0000","average_balance":"1000.0000","velocity_last_hour":10,"hour":23,"cross_border":true,"prior_disputes":2}'
```

Expected: `"score":90`, `"band":"high"`, reason codes `AMOUNT_RATIO_HIGH` (+30),
`VELOCITY_HIGH` (+25), `UNUSUAL_HOUR` (+10), `CROSS_BORDER` (+10), `PRIOR_DISPUTES` (+15).

## 5. Explain the score

Use the `score_id` returned above (it is sequential from a fresh start).

```bash
curl -s http://127.0.0.1:8100/risk/explain/rs-000003
```

Expected: the same score object nested under `"score"`, plus a `"summary"` beginning
`score 90/100 (high): amount 5000.0000 is 5.0000x the average balance 1000.0000 ...`.
An unknown id returns HTTP 404 with `{"error":{"code":"SCORE_NOT_FOUND",...}}`.

## 6. Show the boundary rejecting floats

```bash
curl -s -i -X POST http://127.0.0.1:8100/calculations/fee \
  -H 'content-type: application/json' \
  -d '{"amount":100.5,"percentage":"0.029"}' | tail -n 1
```

Expected body:

```json
{
  "error": {
    "code": "INVALID_MONEY",
    "message": "amount must be a JSON string; numbers are not accepted",
    "field": "amount"
  }
}
```

Try `"amount":"1.23456"` for `PRECISION_ERROR` and `"amount":"NaN"` for `INVALID_MONEY`
(“money must be finite”).

## 7. Batch with a partial failure

```bash
curl -s -X POST http://127.0.0.1:8100/risk/batch \
  -H 'content-type: application/json' \
  -d '{"items":[
    {"amount":"100.0000","average_balance":"1000.0000","velocity_last_hour":1,"hour":12},
    {"amount":100.0,"average_balance":"1000.0000","velocity_last_hour":1,"hour":12},
    {"amount":"5000.0000","average_balance":"1000.0000","velocity_last_hour":10,"hour":23}
  ]}'
```

Expected: HTTP 200, `"scored_count":2`, `"failed_count":1`, statuses
`["ok","error","ok"]`. The error entry has `code: INVALID_MONEY` and `field: amount`; the two good
entries get sequential ids and normal score objects. The invalid item does not consume an id.

## 8. Same checks without a server

```bash
cd /Users/pankaj/baishnviProject/services/analytics
.venv/bin/python - <<'PY'
from fastapi.testclient import TestClient
from fincore_analytics import create_app

with TestClient(create_app()) as client:
    print(client.get("/health").json())
    scored = client.post("/risk/score", json={
        "amount": "5000.0000", "average_balance": "1000.0000",
        "velocity_last_hour": 10, "hour": 23,
        "cross_border": True, "prior_disputes": 2,
    }).json()
    print(scored["score"], scored["band"], [r["code"] for r in scored["reasons"]])
    print(client.get(f"/risk/explain/{scored['score_id']}").json()["summary"].split(":")[0])
PY
```

Expected:

```text
{'status': 'ok', 'service': 'fincore-analytics'}
90 high ['AMOUNT_RATIO_HIGH', 'VELOCITY_HIGH', 'UNUSUAL_HOUR', 'CROSS_BORDER', 'PRIOR_DISPUTES']
score 90/100 (high)
```

## 9. One-sentence summary to close

“FastAPI validates string-only Decimal inputs, delegates arithmetic to the Assessment 05 library,
turns seven caller-supplied signals into an explainable 0–100 score, and keeps the last 50 scores in
memory so any decision can be reconstructed.”
