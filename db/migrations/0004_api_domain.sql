-- ---------------------------------------------------------------------------
-- FinCore · 0004 · API domain tables
--
-- Assessment 02 - Financial REST APIs
-- Assessment 08 - Payment and notification integrations
--
-- These tables are additive. Nothing in 0001-0003 is edited: applied migrations
-- are immutable, so every new rule arrives in a new numbered file.
-- ---------------------------------------------------------------------------

CREATE TYPE beneficiary_status AS ENUM ('active', 'inactive');
CREATE TYPE dispute_status AS ENUM ('open', 'investigating', 'resolved', 'rejected');
CREATE TYPE notification_channel AS ENUM ('email', 'sms', 'push', 'webhook');
CREATE TYPE notification_status AS ENUM ('queued', 'sent', 'failed');
CREATE TYPE provider_payment_status AS ENUM ('pending', 'authorized', 'captured', 'failed', 'refunded');

-- ---------------------------------------------------------------------------
-- Beneficiaries: only the last four digits are ever stored.
-- ---------------------------------------------------------------------------

CREATE TABLE beneficiaries (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id          uuid NOT NULL REFERENCES customers (id) ON DELETE RESTRICT,
  label                text NOT NULL CHECK (length(btrim(label)) BETWEEN 2 AND 60),
  account_number_last4 text NOT NULL CHECK (account_number_last4 ~ '^[0-9]{4}$'),
  bank_code            text NOT NULL CHECK (bank_code ~ '^[A-Z0-9]{4,16}$'),
  currency             currency_code NOT NULL,
  status               beneficiary_status NOT NULL DEFAULT 'active',
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT beneficiaries_customer_label_unique UNIQUE (customer_id, label)
);

CREATE TRIGGER beneficiaries_touch_updated_at
  BEFORE UPDATE ON beneficiaries
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE INDEX beneficiaries_customer_idx ON beneficiaries (customer_id, created_at DESC);

COMMENT ON COLUMN beneficiaries.account_number_last4 IS
  'Synthetic data only. A full account number is never stored in this project.';

-- ---------------------------------------------------------------------------
-- Disputes and their append-only conversation.
-- ---------------------------------------------------------------------------

CREATE TABLE disputes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL REFERENCES transactions (id) ON DELETE RESTRICT,
  customer_id   uuid NOT NULL REFERENCES customers (id) ON DELETE RESTRICT,
  reason        text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 80),
  details       text NOT NULL CHECK (length(btrim(details)) BETWEEN 10 AND 2000),
  status        dispute_status NOT NULL DEFAULT 'open',
  resolution    text CHECK (resolution IS NULL OR length(btrim(resolution)) BETWEEN 10 AND 2000),
  resolved_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT disputes_one_per_transaction UNIQUE (transaction_id, customer_id),
  CONSTRAINT disputes_resolution_pair
    CHECK ((status IN ('resolved', 'rejected')) = (resolution IS NOT NULL)),
  CONSTRAINT disputes_resolved_at_pair
    CHECK ((status IN ('resolved', 'rejected')) = (resolved_at IS NOT NULL))
);

CREATE TRIGGER disputes_touch_updated_at
  BEFORE UPDATE ON disputes
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE INDEX disputes_customer_idx ON disputes (customer_id, created_at DESC);
CREATE INDEX disputes_status_idx ON disputes (status, created_at DESC);

CREATE TABLE dispute_messages (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  dispute_id     uuid NOT NULL REFERENCES disputes (id) ON DELETE CASCADE,
  author_user_id uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  body           text NOT NULL CHECK (length(btrim(body)) BETWEEN 2 AND 2000),
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER dispute_messages_append_only
  BEFORE UPDATE OR DELETE ON dispute_messages
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE INDEX dispute_messages_dispute_idx ON dispute_messages (dispute_id, id);

-- ---------------------------------------------------------------------------
-- Provider payments, webhook receipts and reconciliation.
-- ---------------------------------------------------------------------------

CREATE TABLE provider_payments (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id     uuid NOT NULL REFERENCES transactions (id) ON DELETE RESTRICT,
  provider           text NOT NULL CHECK (length(btrim(provider)) BETWEEN 2 AND 40),
  provider_payment_id text NOT NULL CHECK (length(btrim(provider_payment_id)) BETWEEN 2 AND 120),
  status             provider_payment_status NOT NULL DEFAULT 'pending',
  amount             positive_money NOT NULL,
  currency           currency_code NOT NULL,
  idempotency_key    text NOT NULL CHECK (length(btrim(idempotency_key)) BETWEEN 8 AND 120),
  raw_payload        jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(raw_payload) = 'object'),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT provider_payments_provider_reference_unique UNIQUE (provider, provider_payment_id),
  CONSTRAINT provider_payments_provider_idempotency_unique UNIQUE (provider, idempotency_key)
);

CREATE TRIGGER provider_payments_touch_updated_at
  BEFORE UPDATE ON provider_payments
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE INDEX provider_payments_transaction_idx ON provider_payments (transaction_id, created_at DESC);

CREATE TABLE provider_webhook_events (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider         text NOT NULL CHECK (length(btrim(provider)) BETWEEN 2 AND 40),
  event_id         text NOT NULL CHECK (length(btrim(event_id)) BETWEEN 2 AND 120),
  signature_valid  boolean NOT NULL,
  payload          jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  processed_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT provider_webhook_events_unique UNIQUE (provider, event_id)
);

CREATE TABLE settlement_matches (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_id      uuid NOT NULL REFERENCES settlements (id) ON DELETE RESTRICT,
  transaction_id     uuid NOT NULL REFERENCES transactions (id) ON DELETE RESTRICT,
  provider_payment_id uuid REFERENCES provider_payments (id) ON DELETE SET NULL,
  matched_amount     positive_money NOT NULL,
  currency           currency_code NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT settlement_matches_unique UNIQUE (settlement_id, transaction_id)
);

CREATE TABLE reconciliation_runs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider        text NOT NULL CHECK (length(btrim(provider)) BETWEEN 2 AND 40),
  period_start    timestamptz NOT NULL,
  period_end      timestamptz NOT NULL,
  matched_count   integer NOT NULL DEFAULT 0 CHECK (matched_count >= 0),
  mismatched_count integer NOT NULL DEFAULT 0 CHECK (mismatched_count >= 0),
  notes           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reconciliation_runs_period CHECK (period_end > period_start)
);

-- ---------------------------------------------------------------------------
-- Outbound notifications. Delivery is attempted by the worker, never inline.
-- ---------------------------------------------------------------------------

CREATE TABLE notifications (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  channel            notification_channel NOT NULL,
  recipient          text NOT NULL CHECK (length(btrim(recipient)) BETWEEN 3 AND 200),
  subject            text NOT NULL CHECK (length(btrim(subject)) BETWEEN 3 AND 160),
  body               text NOT NULL CHECK (length(btrim(body)) BETWEEN 3 AND 4000),
  status             notification_status NOT NULL DEFAULT 'queued',
  provider_message_id text,
  attempts           integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 10),
  sent_at            timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notifications_sent_pair
    CHECK ((status = 'sent') = (sent_at IS NOT NULL))
);

CREATE INDEX notifications_pending_idx ON notifications (status, created_at) WHERE status = 'queued';

COMMENT ON TABLE notifications IS
  'Synthetic delivery records. The provider is a local adapter; no real email or SMS is sent.';
