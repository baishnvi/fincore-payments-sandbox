-- ---------------------------------------------------------------------------
-- FinCore · 0001 · Core schema for the double-entry ledger
--
-- Assessment 03 - Double-entry ledger database
--
-- Design rules encoded in this file:
--   1. Money is NUMERIC with at most 4 decimal places, enforced by the domain.
--      Amounts are never floating point, and over-precise input is rejected
--      instead of silently rounded.
--   2. Every ledger entry belongs to exactly one transaction and one ledger
--      account, and all three must agree on currency. Currency agreement is
--      enforced with composite foreign keys, so it cannot drift.
--   3. Ledger entries are append-only (guarded in 0002_ledger_guards.sql).
--   4. The chart of accounts is separate from customer-facing accounts: a
--      customer wallet is a liability account in the ledger, not the ledger
--      itself.
-- ---------------------------------------------------------------------------

CREATE EXTENSION IF NOT EXISTS pgcrypto; -- gen_random_uuid()

-- Domain types: the rules live in one place and every table inherits them.
CREATE DOMAIN currency_code AS text
  CHECK (VALUE ~ '^[A-Z]{3}$');

-- 20 significant digits total, 4 after the decimal point.
-- scale() is checked explicitly because NUMERIC(20,4) would silently round
-- 1.00005 to 1.0001, hiding a data-quality bug instead of reporting it.
CREATE DOMAIN positive_money AS numeric
  CHECK (VALUE > 0 AND scale(VALUE) <= 4 AND VALUE < 10000000000000000);

CREATE DOMAIN non_negative_money AS numeric
  CHECK (VALUE >= 0 AND scale(VALUE) <= 4 AND VALUE < 10000000000000000);

CREATE TYPE customer_status AS ENUM ('active', 'frozen', 'closed');

CREATE TYPE account_status AS ENUM ('active', 'frozen', 'closed');

CREATE TYPE ledger_account_type AS ENUM ('asset', 'liability', 'equity', 'revenue', 'expense');

CREATE TYPE entry_direction AS ENUM ('debit', 'credit');

CREATE TYPE transaction_kind AS ENUM (
  'deposit',
  'withdrawal',
  'transfer',
  'refund',
  'reversal',
  'fee',
  'settlement'
);

CREATE TYPE transaction_status AS ENUM ('pending', 'posted', 'settled', 'failed', 'reversed');

CREATE TYPE hold_status AS ENUM ('active', 'captured', 'released', 'expired');

CREATE TYPE settlement_status AS ENUM ('pending', 'matched', 'mismatched', 'failed');

-- ---------------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------------

CREATE TABLE customers (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name  text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 2 AND 120),
  email      text NOT NULL UNIQUE CHECK (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  status     customer_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE customers IS 'Synthetic customer profiles. Never real personal data.';

-- ---------------------------------------------------------------------------
-- Chart of accounts (the ledger itself)
-- ---------------------------------------------------------------------------

CREATE TABLE ledger_accounts (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code       text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9][A-Z0-9_.-]{2,39}$'),
  name       text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 120),
  type       ledger_account_type NOT NULL,
  currency   currency_code NOT NULL,
  is_system  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Target of the composite foreign keys below: an entry can only reference
  -- (account, currency) pairs that exist, so its currency can never disagree.
  UNIQUE (id, currency)
);

COMMENT ON TABLE ledger_accounts IS
  'Chart of accounts. Customer wallets are liability accounts; the platform cash account is an asset.';

-- ---------------------------------------------------------------------------
-- Customer-facing accounts (wallets)
-- ---------------------------------------------------------------------------

CREATE TABLE accounts (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id       uuid NOT NULL REFERENCES customers (id) ON DELETE RESTRICT,
  ledger_account_id uuid NOT NULL,
  currency          currency_code NOT NULL,
  label             text NOT NULL DEFAULT 'Main wallet' CHECK (length(btrim(label)) BETWEEN 1 AND 60),
  status            account_status NOT NULL DEFAULT 'active',
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ledger_account_id),
  UNIQUE (id, currency),
  CONSTRAINT accounts_ledger_account_fk
    FOREIGN KEY (ledger_account_id, currency) REFERENCES ledger_accounts (id, currency)
    ON DELETE RESTRICT
);

COMMENT ON TABLE accounts IS
  'Customer wallet. One wallet maps to exactly one ledger account of the same currency.';

-- ---------------------------------------------------------------------------
-- Transactions (the business event)
-- ---------------------------------------------------------------------------

CREATE TABLE transactions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference   text NOT NULL UNIQUE CHECK (reference ~ '^[A-Z0-9][A-Z0-9-]{5,39}$'),
  kind        transaction_kind NOT NULL,
  status      transaction_status NOT NULL DEFAULT 'pending',
  amount      positive_money NOT NULL,
  currency    currency_code NOT NULL,
  customer_id uuid REFERENCES customers (id) ON DELETE RESTRICT,
  description text CHECK (description IS NULL OR length(description) <= 280),
  metadata    jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at  timestamptz NOT NULL DEFAULT now(),
  posted_at   timestamptz,
  UNIQUE (id, currency),
  -- A transaction is either posted (and has a posting time) or not posted yet.
  CONSTRAINT transactions_posted_at_matches_status
    CHECK ((status IN ('posted', 'settled', 'reversed')) = (posted_at IS NOT NULL))
);

COMMENT ON TABLE transactions IS
  'Business event header. The money movement itself lives in ledger_entries.';

CREATE INDEX transactions_customer_created_idx ON transactions (customer_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Ledger entries (the money movement)
-- ---------------------------------------------------------------------------

CREATE TABLE ledger_entries (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_id    uuid NOT NULL,
  ledger_account_id uuid NOT NULL,
  direction         entry_direction NOT NULL,
  amount            positive_money NOT NULL,
  currency          currency_code NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ledger_entries_transaction_fk
    FOREIGN KEY (transaction_id, currency) REFERENCES transactions (id, currency)
    ON DELETE RESTRICT,
  CONSTRAINT ledger_entries_account_fk
    FOREIGN KEY (ledger_account_id, currency) REFERENCES ledger_accounts (id, currency)
    ON DELETE RESTRICT
);

COMMENT ON TABLE ledger_entries IS
  'Append-only journal lines. Balanced per transaction; see assert_transaction_balanced() in 0002.';

CREATE INDEX ledger_entries_account_idx ON ledger_entries (ledger_account_id, id);
CREATE INDEX ledger_entries_transaction_idx ON ledger_entries (transaction_id);

-- ---------------------------------------------------------------------------
-- Holds (funds reserved, not yet moved)
-- ---------------------------------------------------------------------------

CREATE TABLE holds (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id     uuid NOT NULL,
  transaction_id uuid,
  amount         positive_money NOT NULL,
  currency       currency_code NOT NULL,
  status         hold_status NOT NULL DEFAULT 'active',
  expires_at     timestamptz NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT holds_account_fk
    FOREIGN KEY (account_id, currency) REFERENCES accounts (id, currency) ON DELETE RESTRICT,
  CONSTRAINT holds_transaction_fk
    FOREIGN KEY (transaction_id, currency) REFERENCES transactions (id, currency)
    ON DELETE RESTRICT,
  CONSTRAINT holds_expiry_after_creation CHECK (expires_at > created_at)
);

CREATE INDEX holds_active_account_idx ON holds (account_id) WHERE status = 'active';

COMMENT ON TABLE holds IS
  'Reservation of available balance. A hold is not a ledger entry; it only reduces available funds.';

-- ---------------------------------------------------------------------------
-- Settlements (provider-side money, reconciled later)
-- ---------------------------------------------------------------------------

CREATE TABLE settlements (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider               text NOT NULL CHECK (length(btrim(provider)) BETWEEN 2 AND 40),
  provider_settlement_id text NOT NULL CHECK (length(btrim(provider_settlement_id)) BETWEEN 2 AND 120),
  amount                 positive_money NOT NULL,
  currency               currency_code NOT NULL,
  status                 settlement_status NOT NULL DEFAULT 'pending',
  settled_at             timestamptz NOT NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  -- The same provider reference must never be recorded twice.
  CONSTRAINT settlements_provider_reference_unique UNIQUE (provider, provider_settlement_id)
);

-- ---------------------------------------------------------------------------
-- Audit trail
-- ---------------------------------------------------------------------------

CREATE TABLE audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id    uuid,
  actor_role  text CHECK (actor_role IS NULL OR length(actor_role) <= 40),
  action      text NOT NULL CHECK (length(btrim(action)) BETWEEN 3 AND 80),
  entity_type text NOT NULL CHECK (length(btrim(entity_type)) BETWEEN 2 AND 60),
  entity_id   text,
  before      jsonb,
  after       jsonb,
  request_id  text CHECK (request_id IS NULL OR length(request_id) <= 64),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_log_entity_idx ON audit_log (entity_type, entity_id, created_at DESC);
CREATE INDEX audit_log_created_idx ON audit_log (created_at DESC);

COMMENT ON TABLE audit_log IS
  'Append-only record of who changed what. Never updated or deleted; guarded in 0002.';
