-- ---------------------------------------------------------------------------
-- FinCore · 0005 · Transfer consistency engine
--
-- Assessment 07 - Transfer consistency engine
-- Assessment 12 - Ledger and payment testing
--
-- Adds idempotency, an outbox and a database-level overdraft guard. All of them
-- are new objects; applied migrations are never edited.
-- ---------------------------------------------------------------------------

CREATE TYPE idempotency_status AS ENUM ('in_progress', 'completed', 'failed');
CREATE TYPE outbox_status AS ENUM ('pending', 'published', 'failed');

-- A retried request returns the original response instead of posting money
-- twice. The hash lets the service detect a reused key with a different body.
CREATE TABLE idempotency_keys (
  scope        text NOT NULL CHECK (length(btrim(scope)) BETWEEN 2 AND 40),
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key          text NOT NULL CHECK (length(btrim(key)) BETWEEN 8 AND 120),
  request_hash text NOT NULL CHECK (request_hash ~ '^sha256:[0-9a-f]{64}$'),
  status       idempotency_status NOT NULL DEFAULT 'in_progress',
  response     jsonb CHECK (response IS NULL OR jsonb_typeof(response) = 'object'),
  error_code   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  PRIMARY KEY (scope, user_id, key),
  CONSTRAINT idempotency_completion_pair
    CHECK ((status = 'in_progress') = (completed_at IS NULL))
);

COMMENT ON TABLE idempotency_keys IS
  'One result per (scope, user, key). A retry with the same body receives the stored response.';

-- Events are inserted in the same transaction as the money movement, so a
-- notification can never be queued for a posting that rolled back.
CREATE TABLE outbox_events (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_type text NOT NULL CHECK (length(btrim(aggregate_type)) BETWEEN 2 AND 60),
  aggregate_id   text NOT NULL CHECK (length(btrim(aggregate_id)) BETWEEN 2 AND 120),
  event_type     text NOT NULL CHECK (length(btrim(event_type)) BETWEEN 3 AND 80),
  payload        jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  status         outbox_status NOT NULL DEFAULT 'pending',
  attempts       integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 20),
  available_at   timestamptz NOT NULL DEFAULT now(),
  published_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT outbox_publication_pair
    CHECK ((status = 'published') = (published_at IS NOT NULL))
);

CREATE INDEX outbox_pending_idx ON outbox_events (status, available_at, created_at)
  WHERE status IN ('pending', 'failed');

-- Optimistic concurrency marker. The transfer service updates it under a row
-- lock; a stale update cannot silently overwrite a concurrent balance change.
ALTER TABLE accounts ADD COLUMN version integer NOT NULL DEFAULT 0;

CREATE VIEW account_available_balances AS
SELECT a.id                                                                AS account_id,
       a.customer_id,
       a.currency,
       a.version,
       (COALESCE(b.credit_total - b.debit_total, 0))::numeric(20, 4)       AS ledger_balance,
       (COALESCE(h.held_amount, 0))::numeric(20, 4)                        AS held_amount,
       (COALESCE(b.credit_total - b.debit_total, 0)
        - COALESCE(h.held_amount, 0))::numeric(20, 4)                      AS available_balance
  FROM accounts a
  LEFT JOIN account_balances b ON b.ledger_account_id = a.ledger_account_id
  LEFT JOIN (
    SELECT account_id, SUM(amount) AS held_amount
      FROM holds
     WHERE status = 'active' AND expires_at > now()
     GROUP BY account_id
  ) h ON h.account_id = a.id;

COMMENT ON VIEW account_available_balances IS
  'Wallet balance after active holds. A transfer reads this under a row lock on accounts.';

-- ---------------------------------------------------------------------------
-- A customer wallet may not go negative. The check is deferred so a complete
-- two-line posting can be written as two statements and validated at COMMIT.
-- System asset/liability accounts are deliberately not restricted here.
-- ---------------------------------------------------------------------------

CREATE FUNCTION assert_wallet_not_overdrawn() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_ledger_account_id uuid;
  v_is_wallet         boolean;
  v_balance           numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_ledger_account_id := OLD.ledger_account_id;
  ELSE
    v_ledger_account_id := NEW.ledger_account_id;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM accounts a
     WHERE a.ledger_account_id = v_ledger_account_id
       AND a.status = 'active'
  ) INTO v_is_wallet;

  IF NOT v_is_wallet THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(SUM(amount) FILTER (WHERE direction = 'credit'), 0)
       - COALESCE(SUM(amount) FILTER (WHERE direction = 'debit'), 0)
    INTO v_balance
    FROM ledger_entries
   WHERE ledger_account_id = v_ledger_account_id;

  IF v_balance < 0 THEN
    RAISE EXCEPTION
      'INSUFFICIENT_FUNDS: wallet ledger account % would have balance %',
      v_ledger_account_id, v_balance
      USING ERRCODE = 'check_violation',
            HINT = 'Post no more than the available balance, including active holds.';
  END IF;

  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER wallet_entries_not_overdrawn
  AFTER INSERT OR UPDATE OR DELETE ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION assert_wallet_not_overdrawn();

COMMENT ON FUNCTION assert_wallet_not_overdrawn() IS
  'Deferred database guard: a customer wallet never becomes a negative liability balance.';
