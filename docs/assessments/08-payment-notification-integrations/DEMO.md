# Demo script · Assessment 08

Total time: about five minutes. Every command below is copy-pasteable. The secrets are local demo
values; no real provider is contacted.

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

## 1. Log in as finance staff

```bash
LOGIN=$(curl -s -X POST $BASE/auth/login -H 'content-type: application/json' \
  -d '{"email":"finance@fincore.test","password":"DemoPass!234"}')
CH=$(echo "$LOGIN" | jq -r '.data.challengeId')
CODE=$(echo "$LOGIN" | jq -r '.data.devCode')
VERIFY=$(curl -s -X POST $BASE/auth/mfa/verify -H 'content-type: application/json' \
  -d "{\"challengeId\":\"$CH\",\"code\":\"$CODE\"}")
ACCESS=$(echo "$VERIFY" | jq -r '.data.accessToken')
ME=$(curl -s $BASE/auth/me -H "authorization: Bearer $ACCESS")
echo "$ME" | jq '[.data.permissions[] | select(. == "payments:manage" or . == "settlements:manage" or . == "notifications:read")]'
UID=$(echo "$ME" | jq -r '.data.user.id')
```

Expected: the three integration permissions are present. Say: "Webhooks are the only integration
route without a user token; they authenticate with a signature instead."

## 2. Record a provider payment for the seeded posted transaction

```bash
PAYMENT=$(curl -s -X POST $BASE/integrations/payments \
  -H "authorization: Bearer $ACCESS" -H 'content-type: application/json' \
  -d '{"transactionId":"40000000-0000-4000-8000-000000000001","provider":"sandbox","providerPaymentId":"PP-DEMO-WEBHOOK-0001","idempotencyKey":"demo-payment-0001"}')
echo "$PAYMENT" | jq '{id: .data.id, status: .data.status, amount: .data.amount, currency: .data.currency}'
PID=$(echo "$PAYMENT" | jq -r '.data.id')
curl -s "$BASE/integrations/payments?transactionId=40000000-0000-4000-8000-000000000001" \
  -H "authorization: Bearer $ACCESS" | jq '[.data[] | {id, providerPaymentId, status}]'
psql "$DATABASE_URL" -c "SELECT event_type, aggregate_type, status
  FROM outbox_events WHERE aggregate_id = '$PID';"
```

Expected: status `pending`, amount `"5000.0000"`, one matching row in the list, and one
`payment.requested` outbox event on `provider_payment`. The payment row and event were written in
the same transaction; no gateway was called.

## 3. An unsigned webhook is rejected

```bash
curl -s -X POST $BASE/integrations/webhooks -H 'content-type: application/json' \
  -d '{"provider":"sandbox","eventId":"demo-unsigned-0001","payload":{}}' \
  | jq '.error | {code, message}'
```

Expected: `401 UNAUTHORIZED` with `Invalid provider signature`. The signature is computed over the
exact bytes `express.json({ verify })` saved in `request.rawBody` (`http/app.ts`).

## 4. A signed webhook updates the payment and is deduplicated

```bash
BODY='{"provider":"sandbox","eventId":"demo-webhook-0001","payload":{"paymentId":"PP-DEMO-WEBHOOK-0001","status":"authorized"}}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$PROVIDER_WEBHOOK_SECRET" -hex | awk '{print $NF}')
curl -s -X POST $BASE/integrations/webhooks -H 'content-type: application/json' \
  -H "x-provider-signature: sha256=$SIG" -d "$BODY" | jq '.data'
curl -s -X POST $BASE/integrations/webhooks -H 'content-type: application/json' \
  -H "x-provider-signature: sha256=$SIG" -d "$BODY" | jq '.data'
curl -s $BASE/integrations/payments/$PID -H "authorization: Bearer $ACCESS" | jq '.data.status'
psql "$DATABASE_URL" -c "SELECT count(*) AS webhook_rows FROM provider_webhook_events
  WHERE provider = 'sandbox' AND event_id = 'demo-webhook-0001';"
```

Expected: both calls return `200` and `signatureValid: true`; the payment status is `authorized`;
`webhook_rows` is `1`. The unique `(provider, event_id)` key makes the repeat harmless.

## 5. Terminal statuses cannot be overwritten

```bash
BODY2='{"provider":"sandbox","eventId":"demo-webhook-0002","payload":{"paymentId":"PP-DEMO-WEBHOOK-0001","status":"captured"}}'
SIG2=$(printf '%s' "$BODY2" | openssl dgst -sha256 -hmac "$PROVIDER_WEBHOOK_SECRET" -hex | awk '{print $NF}')
curl -s -X POST $BASE/integrations/webhooks -H 'content-type: application/json' \
  -H "x-provider-signature: $SIG2" -d "$BODY2" | jq '.data.status'
curl -s $BASE/integrations/payments/$PID -H "authorization: Bearer $ACCESS" | jq '.data.status'

BODY3='{"provider":"sandbox","eventId":"demo-webhook-0003","payload":{"paymentId":"PP-DEMO-WEBHOOK-0001","status":"failed"}}'
SIG3=$(printf '%s' "$BODY3" | openssl dgst -sha256 -hmac "$PROVIDER_WEBHOOK_SECRET" -hex | awk '{print $NF}')
curl -s -X POST $BASE/integrations/webhooks -H 'content-type: application/json' \
  -H "x-provider-signature: sha256=$SIG3" -d "$BODY3" | jq '.data.status'
curl -s $BASE/integrations/payments/$PID -H "authorization: Bearer $ACCESS" | jq '.data.status'
```

Expected: the status goes to `captured`, then the later `failed` event is accepted as a webhook but
the payment stays `captured`. The `UPDATE ... WHERE status NOT IN ('captured','refunded','failed')`
guard in `integrations.repo.ts` enforces that. The bare hex header in step 5 also shows that the
optional `sha256=` prefix is accepted.

## 6. Run one worker cycle to queue and deliver the notification

```bash
cd services/worker
DATABASE_URL="postgres://pankaj@127.0.0.1:5432/fincore_dev" \
  ../../node_modules/.bin/tsx -e "import { Pool } from 'pg'; import { loadWorkerConfig } from './src/config.ts'; import { createWorkerLogger } from './src/logger.ts'; import { publishOutbox } from './src/outbox.ts'; import { deliverNotifications } from './src/notifications.ts'; void (async () => { const c = loadWorkerConfig(); const pool = new Pool({ connectionString: c.databaseUrl }); const log = createWorkerLogger('info'); console.log('outbox', await publishOutbox(pool, log, c.batchSize, c.maxAttempts)); console.log('delivery', await deliverNotifications(pool, log, c.batchSize, c.maxAttempts)); await pool.end(); })();"
cd ../..
```

Expected: `outbox { published: 1, failed: 0, skipped: 0 }` and
`delivery { sent: 1, failed: 0 }`. No Redis is needed; `FOR UPDATE SKIP LOCKED` protects the claims.

## 7. Read the notification through the API

```bash
curl -s "$BASE/integrations/notifications?userId=$UID" -H "authorization: Bearer $ACCESS" \
  | jq '.data | map({channel, subject, status, attempts, providerMessageId: (.id | "local-" + .)})'
psql "$DATABASE_URL" -c "SELECT n.channel, n.subject, n.status, n.attempts, n.provider_message_id
  FROM notifications n WHERE n.user_id = '$UID';"
```

Expected: an `email` notification with subject `Payment requested`, status `sent`, `attempts` `1`,
and a provider message id shaped like `local-<notification id>`. The subject/body come from the
`payment.requested` template in `services/worker/src/outbox.ts`.

## 8. Settlement and reconciliation

```bash
SETTLED=$(date -u +%Y-%m-%dT%H:%M:%SZ)
curl -s -X POST $BASE/integrations/settlements -H "authorization: Bearer $ACCESS" \
  -H 'content-type: application/json' \
  -d "{\"provider\":\"sandbox\",\"providerSettlementId\":\"DEMO-NO-MATCH\",\"amount\":\"1.0000\",\"currency\":\"INR\",\"settledAt\":\"$SETTLED\"}" \
  | jq '{providerSettlementId: .data.providerSettlementId, status: .data.status}'
curl -s -X POST "$BASE/integrations/reconciliation?provider=sandbox&periodStart=2026-01-01T00:00:00Z&periodEnd=2027-01-01T00:00:00Z" \
  -H "authorization: Bearer $ACCESS" \
  | jq '{matchedCount: .data.matchedCount, mismatchedCount: .data.mismatchedCount, matched: .data.matched}'
psql "$DATABASE_URL" -c "SELECT provider, matched_count, mismatched_count
  FROM reconciliation_runs ORDER BY created_at DESC LIMIT 1;"
```

Expected: the new settlement has status `pending` (the reconciliation query does not rewrite it)
and does **not** appear in `matched` because no transaction has that reference; `matchedCount` is
`2` for the two seed deposits, `mismatchedCount` is `1`, and one `reconciliation_runs` row records
the counts.

## 9. Prove it with tests

```bash
pnpm --filter @fincore/api test
pnpm --filter @fincore/worker test
make check
```

Expected: all commands exit 0 with no failures. Test output is captured in TEST-REPORT.txt.

## 10. One-sentence summary to close

"The API records provider payments and settlements with stable constraints, accepts webhooks only
with a valid raw-body HMAC and dedupes them in PostgreSQL, and leaves notification delivery to a
worker that can retry safely — no external system is really contacted."
