# Demo script · Assessment 13

Total time: about four minutes. Every command below is copy-pasteable. The secrets are local demo
values; all data is synthetic.

```bash
cd /Users/pankaj/baishnviProject
export DATABASE_URL="postgres://pankaj@127.0.0.1:5432/fincore_dev"
export JWT_SECRET="local_demo_jwt_secret_0123456789abcdef"
export MFA_SECRET="local_demo_mfa_secret_0123456789abcdef"
export PROVIDER_WEBHOOK_SECRET="local_demo_webhook_secret_0123456789abcdef"
make demo
pnpm --filter @fincore/api exec tsx src/server.ts &
sleep 2
BASE=http://127.0.0.1:4100
```

## 1. Request id and the two probe shapes

```bash
curl -si -H 'x-request-id: review-contract-01' $BASE/health | grep -i 'x-request-id\|status'
curl -s $BASE/ready | jq .
```

Expected: the response header `x-request-id: review-contract-01` is echoed and the body is
`{"status":"ok"}`. `/ready` returns `{"status":"ready"}`. Probes are deliberately **not** wrapped in
`{ data, requestId }`.

## 2. Success and error envelopes share a request id

```bash
LOGIN=$(curl -s -X POST $BASE/v1/auth/login -H 'content-type: application/json' \
  -d '{"email":"customer@fincore.test","password":"DemoPass!234"}')
echo "$LOGIN" | jq '{topLevelKeys: keys, hasChallenge: (.data.challengeId | length > 0)}'
curl -s -D /tmp/fincore-headers.txt $BASE/v1/accounts | jq '{code: .error.code, message: .error.message, requestId}'
grep -i '^x-request-id' /tmp/fincore-headers.txt
```

Expected: the login response has exactly `data` and `requestId`; the unauthenticated accounts call
returns `401 UNAUTHORIZED` with a `requestId` that matches the response header.

## 3. Validation errors carry field paths, not prose alone

```bash
curl -s -X POST $BASE/v1/transfers -H 'content-type: application/json' \
  -d '{"fromAccountId":"bad","amount":12.5,"currency":"INR","idempotencyKey":"short"}' \
  | jq '{code: .error.code, paths: [.error.details[].path]}'
curl -s -X POST $BASE/v1/transfers -H 'content-type: application/json' \
  -d '{"fromAccountId":' | jq '.error | {code, message}'
```

Expected: `VALIDATION_ERROR` with paths including `fromAccountId`, `amount` and `idempotencyKey`.
Malformed JSON produces `VALIDATION_ERROR` / `Request body is not valid JSON`. Both keep the same
envelope.

## 4. Money is a decimal string with at most four places

```bash
LOGIN=$(curl -s -X POST $BASE/auth/login -H 'content-type: application/json' \
  -d '{"email":"customer@fincore.test","password":"DemoPass!234"}')
CH=$(echo "$LOGIN" | jq -r '.data.challengeId')
CODE=$(echo "$LOGIN" | jq -r '.data.devCode')
ACCESS=$(curl -s -X POST $BASE/auth/mfa/verify -H 'content-type: application/json' \
  -d "{\"challengeId\":\"$CH\",\"code\":\"$CODE\"}" | jq -r '.data.accessToken')
curl -s -X POST $BASE/transfers -H "authorization: Bearer $ACCESS" -H 'content-type: application/json' \
  -d '{"fromAccountId":"30000000-0000-4000-8000-000000000001","toAccountId":"30000000-0000-4000-8000-000000000002","amount":"10.12345","currency":"INR","idempotencyKey":"contract-too-precise-1"}' \
  | jq '.error | {code, details}'
curl -s $BASE/accounts -H "authorization: Bearer $ACCESS" \
  | jq '.data[0] | {ledgerBalance, availableBalance, balance, currency}'
```

Expected: five decimal places are rejected with a `VALIDATION_ERROR` detail for `amount` (no
rounding). Account balances are strings such as `"5000.0000"`, never JSON numbers.

## 5. The versioned prefix is the same contract

```bash
curl -s $BASE/accounts -H "authorization: Bearer $ACCESS" | jq '.data[0].id'
curl -s $BASE/v1/accounts -H "authorization: Bearer $ACCESS" | jq '.data[0].id'
curl -s $BASE/v1/transfers/00000000-0000-4000-8000-000000000000 \
  -H "authorization: Bearer $ACCESS" | jq -r '.error.code'
```

Expected: the same wallet id from both prefixes; the unknown route returns `NOT_FOUND` in the same
envelope. `/health` and `/ready` exist only without `/v1`.

## 6. FastAPI publishes a generated contract

```bash
make analytics-run &
sleep 3
curl -s http://127.0.0.1:8100/openapi.json \
  | jq '{title: .info.title, paths: (.paths | keys), riskScoreModel: .components.schemas.RiskScoreResponse.required}'
curl -s -X POST http://127.0.0.1:8100/calculations/fee \
  -H 'content-type: application/json' \
  -d '{"amount":"10.0000","percentage":"0.0200"}' | jq .
curl -s -X POST http://127.0.0.1:8100/calculations/fee \
  -H 'content-type: application/json' \
  -d '{"amount":10.0,"percentage":"0.0200"}' | jq .error
```

Expected: the OpenAPI document lists `/calculations/fee`, `/calculations/interest`,
`/calculations/amortize`, `/risk/score`, `/risk/batch` and `/risk/explain/{score_id}` with typed
schemas. The valid fee call returns four-place strings (`gross: "10.0000"`, `percentage_fee:
"0.2000"`, `net: "9.8000"`). The numeric amount is rejected with `422` and
`code: "INVALID_MONEY"`, `field: "amount"` — the analytics error envelope has `field`, not
`details`, and no request id.

## 7. The browser client validates what it receives

```bash
pnpm --filter @fincore/web test
grep -n "toAccountId\|createdAt" apps/web/lib/api-contracts.ts apps/web/lib/api-parse.ts \
  services/api/src/modules/transfers/transfers.service.ts
```

Expected: the frontend tests exit 0. The grep shows the known drift: `parseTransferReceipt()`
requires `createdAt` and a string `toAccountId`, while the API result has neither `createdAt` nor a
non-null `toAccountId` for external payouts. This is listed honestly in `README.md`.

## 8. Prove the contracts with tests

```bash
pnpm --filter @fincore/api test
make check
```

Expected: both exit 0 with no failures. Test output is captured in TEST-REPORT.txt.

## 9. One-sentence summary to close

"Every domain response is `{ data, requestId }` or `{ error: { code, message, details }, requestId }`,
money is always a four-place decimal string, Zod/Pydantic reject bad shapes at the edge, and the
client parses unknown JSON into typed view models instead of casting it."
