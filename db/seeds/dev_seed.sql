-- ---------------------------------------------------------------------------
-- FinCore · synthetic demo data
--
-- All people, balances and references below are fictional. No real customer,
-- payment or credential data may ever be placed in this file.
--
-- The seed is idempotent: running it twice changes nothing.
-- ---------------------------------------------------------------------------

INSERT INTO customers (id, full_name, email)
VALUES
  ('10000000-0000-4000-8000-000000000001', 'Aarav Sharma', 'aarav.sharma@example.test'),
  ('10000000-0000-4000-8000-000000000002', 'Meera Iyer',   'meera.iyer@example.test')
ON CONFLICT (id) DO NOTHING;

-- Platform chart of accounts.
INSERT INTO ledger_accounts (id, code, name, type, currency, is_system)
VALUES
  ('20000000-0000-4000-8000-000000000001', 'CASH.SETTLEMENT', 'Platform cash at settlement bank', 'asset',     'INR', true),
  ('20000000-0000-4000-8000-000000000002', 'REVENUE.FEES',     'Fee revenue',                     'revenue',   'INR', true),
  ('20000000-0000-4000-8000-000000000011', 'WALLET.AARAV',     'Aarav Sharma wallet',             'liability', 'INR', false),
  ('20000000-0000-4000-8000-000000000012', 'WALLET.MEERA',     'Meera Iyer wallet',               'liability', 'INR', false),
  ('20000000-0000-4000-8000-000000000013', 'WALLET.AARAV.SAV', 'Aarav Sharma savings wallet',     'liability', 'INR', false)
ON CONFLICT (id) DO NOTHING;

-- One customer wallet per ledger account.
INSERT INTO accounts (id, customer_id, ledger_account_id, currency, label)
VALUES
  ('30000000-0000-4000-8000-000000000001',
   '10000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000011',
   'INR', 'Main wallet'),
  ('30000000-0000-4000-8000-000000000002',
   '10000000-0000-4000-8000-000000000002',
   '20000000-0000-4000-8000-000000000012',
   'INR', 'Main wallet'),
  ('30000000-0000-4000-8000-000000000003',
   '10000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000013',
   'INR', 'Savings wallet')
ON CONFLICT (id) DO NOTHING;

-- Opening deposits: platform cash (asset) debited, customer wallet (liability)
-- credited. Assets and liabilities both increase - the books stay level.
INSERT INTO transactions (id, reference, kind, status, amount, currency, customer_id, description, posted_at)
VALUES
  ('40000000-0000-4000-8000-000000000001', 'SEED-DEPOSIT-AARAV', 'deposit', 'posted', 5000.0000, 'INR',
   '10000000-0000-4000-8000-000000000001', 'Opening balance (synthetic)', now()),
  ('40000000-0000-4000-8000-000000000002', 'SEED-DEPOSIT-MEERA', 'deposit', 'posted', 2500.0000, 'INR',
   '10000000-0000-4000-8000-000000000002', 'Opening balance (synthetic)', now()),
  ('40000000-0000-4000-8000-000000000003', 'SEED-DEPOSIT-AARAV-SAV', 'deposit', 'posted', 1500.0000, 'INR',
   '10000000-0000-4000-8000-000000000001', 'Opening savings balance (synthetic)', now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO ledger_entries (transaction_id, ledger_account_id, direction, amount, currency)
SELECT v.transaction_id, v.ledger_account_id, v.direction::entry_direction, v.amount, v.currency
  FROM (VALUES
    ('40000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000001'::uuid, 'debit',  5000.0000, 'INR'),
    ('40000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000011'::uuid, 'credit', 5000.0000, 'INR'),
    ('40000000-0000-4000-8000-000000000002'::uuid, '20000000-0000-4000-8000-000000000001'::uuid, 'debit',  2500.0000, 'INR'),
    ('40000000-0000-4000-8000-000000000002'::uuid, '20000000-0000-4000-8000-000000000012'::uuid, 'credit', 2500.0000, 'INR'),
    ('40000000-0000-4000-8000-000000000003'::uuid, '20000000-0000-4000-8000-000000000001'::uuid, 'debit',  1500.0000, 'INR'),
    ('40000000-0000-4000-8000-000000000003'::uuid, '20000000-0000-4000-8000-000000000013'::uuid, 'credit', 1500.0000, 'INR')
  ) AS v (transaction_id, ledger_account_id, direction, amount, currency)
  WHERE NOT EXISTS (
    SELECT 1 FROM ledger_entries e WHERE e.transaction_id = v.transaction_id
  );

INSERT INTO audit_log (actor_role, action, entity_type, entity_id, after)
SELECT 'system', 'demo.seed', 'database', 'fincore_dev', jsonb_build_object('customers', 2, 'wallets', 2)
  WHERE NOT EXISTS (SELECT 1 FROM audit_log WHERE action = 'demo.seed');

-- Synthetic beneficiaries. Only the last four digits are stored.
INSERT INTO beneficiaries (id, customer_id, label, account_number_last4, bank_code, currency)
VALUES
  ('50000000-0000-4000-8000-000000000001',
   '10000000-0000-4000-8000-000000000001', 'Rent account', '4242', 'HDFC0001', 'INR'),
  ('50000000-0000-4000-8000-000000000002',
   '10000000-0000-4000-8000-000000000002', 'Savings account', '9001', 'ICIC0002', 'INR')
ON CONFLICT (id) DO NOTHING;

-- The seed deposits also appear as captured sandbox provider payments.
INSERT INTO provider_payments
  (id, transaction_id, provider, provider_payment_id, status, amount, currency, idempotency_key, raw_payload)
VALUES
  ('60000000-0000-4000-8000-000000000001',
   '40000000-0000-4000-8000-000000000001', 'sandbox', 'PP-SEED-AARAV', 'captured',
   5000.0000, 'INR', 'seed-aarav-deposit-0001', '{"source":"seed"}'::jsonb),
  ('60000000-0000-4000-8000-000000000002',
   '40000000-0000-4000-8000-000000000002', 'sandbox', 'PP-SEED-MEERA', 'captured',
   2500.0000, 'INR', 'seed-meera-deposit-0001', '{"source":"seed"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- Settlements deliberately carry the transaction reference so reconciliation
-- can match them by exact amount without a provider API.
INSERT INTO settlements
  (id, provider, provider_settlement_id, amount, currency, status, settled_at)
VALUES
  ('70000000-0000-4000-8000-000000000001', 'sandbox', 'SEED-DEPOSIT-AARAV',
   5000.0000, 'INR', 'matched', now()),
  ('70000000-0000-4000-8000-000000000002', 'sandbox', 'SEED-DEPOSIT-MEERA',
   2500.0000, 'INR', 'matched', now())
ON CONFLICT (id) DO NOTHING;

-- A stored, explained risk decision so the customer-facing risk page has
-- something to display immediately after login. Real scoring can replace it.
INSERT INTO risk_assessments (id, customer_id, scope, score, band, reasons, source)
VALUES
  ('80000000-0000-4000-8000-000000000001',
   '10000000-0000-4000-8000-000000000001',
   'demo.seed', 18, 'low',
   '["Fictional demo profile", "No disputed transactions in the sample"]'::jsonb,
   'local')
ON CONFLICT (id) DO NOTHING;
