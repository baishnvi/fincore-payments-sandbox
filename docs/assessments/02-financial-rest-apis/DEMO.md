# Demo script · Assessment 02

Total time: about four minutes. Every command below is copy-pasteable. The secrets exported here are
local demo values, not real credentials.

```bash
cd /Users/pankaj/baishnviProject
export DATABASE_URL="postgres://pankaj@127.0.0.1:5432/fincore_dev"
export JWT_SECRET="local_demo_jwt_secret_0123456789abcdef"
export MFA_SECRET="local_demo_mfa_secret_0123456789abcdef"
export PROVIDER_WEBHOOK_SECRET="local_demo_webhook_secret_0123456789abcdef"
make demo
pnpm --filter @fincore/api exec tsx src/server.ts &
sleep 2
BASE=http://127.0.0.1:4100/v1
```

## 1. Health and the versioned prefix

```bash
curl -s http://127.0.0.1:4100/health | jq .
curl -s -o /dev/null -w '%{http_code}\n' $BASE/accounts
```

Expected: `{"status":"ok"}` from `/health`, then `401` from `$BASE/accounts`. Domain routers are
mounted at both `/accounts` and `/v1/accounts`; the raw probes are only unprefixed.

## 2. Log in with MFA

```bash
LOGIN=$(curl -s -X POST $BASE/auth/login -H 'content-type: application/json' \
  -d '{"email":"customer@fincore.test","password":"DemoPass!234"}')
echo "$LOGIN" | jq '.data | {challengeId, devCode}'
CH=$(echo "$LOGIN" | jq -r '.data.challengeId')
CODE=$(echo "$LOGIN" | jq -r '.data.devCode')
VERIFY=$(curl -s -X POST $BASE/auth/mfa/verify -H 'content-type: application/json' \
  -d "{\"challengeId\":\"$CH\",\"code\":\"$CODE\"}")
ACCESS=$(echo "$VERIFY" | jq -r '.data.accessToken')
echo "$VERIFY" | jq '{user: .data.user.role, hasAccess: (.data.accessToken | length > 0)}'
curl -s $BASE/auth/me -H "authorization: Bearer $ACCESS" | jq '.data.user, .data.permissions'
```

Expected: the login response contains a challenge id and a `devCode` (development only); no access
token is present until the challenge is verified. After verification, `/auth/me` shows role
`customer` with `accounts:read`, `beneficiaries:manage`, `transfers:create`, `disputes:create`,
`transactions:read`, and `risk:read`.

## 3. Read accounts and transactions

```bash
curl -s $BASE/accounts -H "authorization: Bearer $ACCESS" \
  | jq '.data[0] | {id, label, currency, ledgerBalance, availableBalance, version}'
curl -s $BASE/transactions -H "authorization: Bearer $ACCESS" \
  | jq '[.data[] | {reference, status, amount, currency}]'
```

Expected: one wallet with `id` `30000000-0000-4000-8000-000000000001`, label `Main wallet`,
`ledgerBalance` and `availableBalance` both `"5000.0000"`, `version` `0`. The customer-scoped
transaction list contains the synthetic deposit `SEED-DEPOSIT-AARAV`; `SEED-DEPOSIT-MEERA` is
visible to finance staff, not to Aarav.

Say: "Money is a decimal string on the wire. BigInt in the API, `NUMERIC(20,4)` in PostgreSQL;
no JavaScript number touches this value."

## 4. RBAC denies the customer

```bash
curl -s -o /tmp/fincore-rbac.json -w '%{http_code}\n' \
  $BASE/ops/ledger-summary -H "authorization: Bearer $ACCESS"
jq '.error.code' /tmp/fincore-rbac.json
```

Expected: `403`, then `FORBIDDEN`. The permission is granted only to `finance_admin` and
`platform_admin` in `modules/identity/rbac.ts`.

## 5. Invalid input produces a useful error

```bash
curl -s -X POST $BASE/transfers -H "authorization: Bearer $ACCESS" \
  -H 'content-type: application/json' \
  -d '{"fromAccountId":"not-a-uuid","amount":12.5,"currency":"INR","idempotencyKey":"short"}' \
  | jq '{code: .error.code, details: .error.details}'
```

Expected: `400` with `VALIDATION_ERROR`. `details` is an array of `{path, message}` entries
covering the malformed UUID, the numeric amount (a string is required), and the too-short key.
The schema is `modules/transfers/transfers.schema.ts`; the middleware is
`http/middleware/validate.ts`.

## 6. A successful write through the same surface

```bash
TRANSFER=$(curl -s -X POST $BASE/transfers -H "authorization: Bearer $ACCESS" \
  -H 'content-type: application/json' \
  -d '{"fromAccountId":"30000000-0000-4000-8000-000000000001","toAccountId":"30000000-0000-4000-8000-000000000002","amount":"125.5000","currency":"INR","idempotencyKey":"demo-rest-api-0001"}')
echo "$TRANSFER" | jq '{reference: .data.reference, status: .data.status, amount: .data.amount, version: .data.version}'
REF=$(echo "$TRANSFER" | jq -r '.data.reference')
psql "$DATABASE_URL" -c "SELECT t.reference, e.direction, e.amount
  FROM ledger_entries e JOIN transactions t ON t.id = e.transaction_id
  WHERE t.reference = '$REF' ORDER BY e.id;"
```

Expected: `status` `"posted"` and `version` `1`. The SQL shows exactly two lines for the reference,
one `debit` and one `credit`, both `125.5000`.

## 7. Prove it with tests

```bash
pnpm --filter @fincore/api test
make check
```

Expected: both commands exit 0 with no failures. Test output is captured in TEST-REPORT.txt.

## 8. One-sentence summary to close

"The REST layer is a thin, versioned HTTP shell over the same business services: Zod validates the
shape, Bearer JWT plus RBAC decides who may call it, a single error envelope explains failure, and
money stays an exact decimal string from request to database."
