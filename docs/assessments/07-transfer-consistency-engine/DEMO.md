# Demo script · Assessment 07

Total time: about five minutes. Every command below is copy-pasteable. The secrets are local demo
values, not real credentials.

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

## 1. Start with a known balance and a customer token

```bash
LOGIN=$(curl -s -X POST $BASE/auth/login -H 'content-type: application/json' \
  -d '{"email":"customer@fincore.test","password":"DemoPass!234"}')
CH=$(echo "$LOGIN" | jq -r '.data.challengeId')
CODE=$(echo "$LOGIN" | jq -r '.data.devCode')
ACCESS=$(curl -s -X POST $BASE/auth/mfa/verify -H 'content-type: application/json' \
  -d "{\"challengeId\":\"$CH\",\"code\":\"$CODE\"}" | jq -r '.data.accessToken')
curl -s $BASE/accounts -H "authorization: Bearer $ACCESS" \
  | jq '.data[0] | {id, ledgerBalance, availableBalance, version}'
```

Expected: Aarav's wallet `30000000-0000-4000-8000-000000000001` has `ledgerBalance` and
`availableBalance` `"5000.0000"` and `version` `0`.

## 2. Post an internal transfer

```bash
TRANSFER=$(curl -s -X POST $BASE/transfers -H "authorization: Bearer $ACCESS" \
  -H 'content-type: application/json' \
  -d '{"fromAccountId":"30000000-0000-4000-8000-000000000001","toAccountId":"30000000-0000-4000-8000-000000000002","amount":"125.5000","currency":"INR","idempotencyKey":"demo-transfer-0001"}')
echo "$TRANSFER" | jq '{reference: .data.reference, status: .data.status, kind: .data.kind, amount: .data.amount, version: .data.version}'
REF=$(echo "$TRANSFER" | jq -r '.data.reference')
```

Expected: `status` `"posted"`, `kind` `"transfer"`, `amount` `"125.5000"`, `version` `1`, and a
reference like `TR-...`. Say: "One HTTP call became one database transaction."

## 3. Show the double-entry lines

```bash
psql "$DATABASE_URL" -c "SELECT t.reference, e.direction, la.code, e.amount
  FROM ledger_entries e
  JOIN transactions t ON t.id = e.transaction_id
  JOIN ledger_accounts la ON la.id = e.ledger_account_id
  WHERE t.reference = '$REF' ORDER BY e.id;"
psql "$DATABASE_URL" -c "SELECT count(*) AS violations FROM ledger_invariant_violations;"
```

Expected: exactly two lines for `$REF` — `debit` on `WALLET.AARAV` and `credit` on
`WALLET.MEERA`, both `125.5000`. `violations` is `0`.

## 4. Retry the same request, then reuse the key incorrectly

```bash
REPLAY=$(curl -s -X POST $BASE/transfers -H "authorization: Bearer $ACCESS" \
  -H 'content-type: application/json' \
  -d '{"fromAccountId":"30000000-0000-4000-8000-000000000001","toAccountId":"30000000-0000-4000-8000-000000000002","amount":"125.5000","currency":"INR","idempotencyKey":"demo-transfer-0001"}')
echo "$REPLAY" | jq '{sameReference: (.data.reference == "'$REF'"), status: .data.status, version: .data.version}'

curl -s -X POST $BASE/transfers -H "authorization: Bearer $ACCESS" \
  -H 'content-type: application/json' \
  -d '{"fromAccountId":"30000000-0000-4000-8000-000000000001","toAccountId":"30000000-0000-4000-8000-000000000002","amount":"999.0000","currency":"INR","idempotencyKey":"demo-transfer-0001"}' \
  | jq '.error | {code, message}'
```

Expected: the replay has the same reference, status `posted`, version `1` — no second posting.
The third call is `409 CONFLICT` with `Idempotency key was already used with a different request`.
Only one transaction exists for `$REF`.

## 5. Check balances and the outbox event written with the posting

```bash
curl -s $BASE/accounts -H "authorization: Bearer $ACCESS" \
  | jq '.data | map({id, availableBalance, version})'
psql "$DATABASE_URL" -c "SELECT event_type, status, aggregate_id,
       payload->>'reference' AS reference
  FROM outbox_events WHERE event_type = 'transfer.posted'
  ORDER BY created_at DESC LIMIT 1;"
```

Expected: Aarav's `availableBalance` is `"4874.5000"` with `version` `1`; Meera's is
`"2625.5000"` with `version` `1`. The outbox row is `pending` (until the worker runs), has event
type `transfer.posted`, and carries the same reference. It was inserted with the posting's
`PoolClient`, so it cannot exist without the money movement.

## 6. Reject an overdraft before posting

```bash
curl -s -X POST $BASE/transfers -H "authorization: Bearer $ACCESS" \
  -H 'content-type: application/json' \
  -d '{"fromAccountId":"30000000-0000-4000-8000-000000000001","toAccountId":"30000000-0000-4000-8000-000000000002","amount":"99999.0000","currency":"INR","idempotencyKey":"demo-overdraft-0001"}' \
  | jq '.error | {code, message}'
```

Expected: `409 CONFLICT` with `Insufficient available balance`. The balance check uses the
hold-adjusted view while holding a row lock. No transaction, ledger entry or outbox row is written.

## 7. Show the database guard as the last line of defence

This bypasses the API and attempts a _balanced_ posting that nevertheless overdraws a wallet.

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "BEGIN;
INSERT INTO transactions (id, reference, kind, status, amount, currency, customer_id, description, posted_at)
VALUES ('91000000-0000-4000-8000-000000000001', 'DEMO-OVERDRAFT', 'transfer', 'posted',
        99999.0000, 'INR', '10000000-0000-4000-8000-000000000001', 'synthetic guard test', now());
INSERT INTO ledger_entries (transaction_id, ledger_account_id, direction, amount, currency) VALUES
 ('91000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000011', 'debit',  99999.0000, 'INR'),
 ('91000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'credit', 99999.0000, 'INR');
COMMIT;"
psql "$DATABASE_URL" -c "SELECT count(*) AS rows_left FROM transactions WHERE reference = 'DEMO-OVERDRAFT';"
```

Expected: `ERROR: INSUFFICIENT_FUNDS: wallet ledger account ... would have balance -...` at
`COMMIT`, and `rows_left` is `0`. The deferred trigger in migration `0005` fires once both lines
exist; nothing is left behind.

## 8. Optionally show an external payout

```bash
curl -s -X POST $BASE/transfers -H "authorization: Bearer $ACCESS" \
  -H 'content-type: application/json' \
  -d '{"fromAccountId":"30000000-0000-4000-8000-000000000001","beneficiaryId":"50000000-0000-4000-8000-000000000001","amount":"50.0000","currency":"INR","idempotencyKey":"demo-external-0001"}' \
  | jq '{kind: .data.kind, toAccountId: .data.toAccountId, beneficiaryId: .data.beneficiaryId}'
```

Expected: `kind` is `"withdrawal"`, `toAccountId` is `null`, `beneficiaryId` is the seeded value,
and the credit side of the posting lands on `CASH.SETTLEMENT`. No real payout instruction is sent.

## 9. Prove it with tests

```bash
pnpm --filter @fincore/api test
make check
```

Expected: both commands exit 0 with no failures. Test output is captured in TEST-REPORT.txt.

## 10. One-sentence summary to close

"A transfer is one transaction: an atomic idempotency claim, locked wallets, a balance read from a
hold-aware view, a balanced posting, a version bump, an outbox event and an audit row — with a
deferred database trigger still guarding the wallet at commit."
