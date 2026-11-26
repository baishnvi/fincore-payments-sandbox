# Demo script · Assessment 04

```bash
cd /Users/pankaj/baishnviProject
export DATABASE_URL="postgres://pankaj@127.0.0.1:5432/fincore_dev"
make db-reset && make db-seed
pnpm --filter @fincore/api exec tsx src/server.ts &
sleep 2
```

## 1. Login and MFA

```bash
BASE=http://127.0.0.1:4100
LOGIN=$(curl -s -X POST $BASE/auth/login -H 'content-type: application/json' \
  -d '{"email":"finance@fincore.test","password":"DemoPass!234"}')
echo "$LOGIN" | jq '.data | {challengeId, devCode}'
```

Say: "The password is verified, but no session exists yet. A one-time code is issued and must be
verified before any token is handed out."

```bash
CH=$(echo "$LOGIN" | jq -r '.data.challengeId')
CODE=$(echo "$LOGIN" | jq -r '.data.devCode')
VERIFY=$(curl -s -X POST $BASE/auth/mfa/verify -H 'content-type: application/json' \
  -d "{\"challengeId\":\"$CH\",\"code\":\"$CODE\"}")
echo "$VERIFY" | jq '{accessToken: .data.accessToken[:24]}'
ACCESS=$(echo "$VERIFY" | jq -r '.data.accessToken')
```

The challenge is single-use, so the token is captured from this first verification.

## 2. Read the profile

```bash
curl -s $BASE/auth/me -H "authorization: Bearer $ACCESS" | jq '.data.user, .data.permissions'
```

## 3. RBAC

Log in as `customer@fincore.test` and call `/ops/ledger-summary`: expect `403 FORBIDDEN`.
Log in as `finance@fincore.test` and call the same endpoint: expect `200` with the trial balance.

## 4. Step-up and transaction confirmation

```bash
# finance admin without step-up
curl -s -X POST $BASE/transactions/<id>/confirm -H "authorization: Bearer $ACCESS" | jq '.error.code'
# STEP_UP_REQUIRED

# open a step-up window
STEP=$(curl -s -X POST $BASE/auth/step-up/start -H "authorization: Bearer $ACCESS" \
  -H 'content-type: application/json' -d '{"password":"DemoPass!234"}')
SCH=$(echo "$STEP" | jq -r '.data.challengeId')
SCODE=$(echo "$STEP" | jq -r '.data.devCode')
curl -s -X POST $BASE/auth/step-up/verify -H "authorization: Bearer $ACCESS" \
  -H 'content-type: application/json' -d "{\"challengeId\":\"$SCH\",\"code\":\"$SCODE\"}"

# confirm now succeeds
curl -s -X POST $BASE/transactions/<id>/confirm -H "authorization: Bearer $ACCESS" | jq '.data.confirmedBy'
```

## 5. Token theft detection

Log in, refresh once, then replay the original refresh token: both the replay and the legitimately
rotated token are rejected with `SESSION_EXPIRED`.

## 6. Prove it with tests

```bash
make test-api
```

Expected: 50 tests passing (22 identity HTTP, 22 ledger SQL, 6 password unit).

## 7. One-sentence summary to close

"Identity is a two-factor, rotating-session design with role-based permissions and step-up
authentication for sensitive actions, and every rule is either a database constraint or a typed
error with a stable code."
