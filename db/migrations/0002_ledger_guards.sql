-- ---------------------------------------------------------------------------
-- FinCore · 0002 · Guards: immutability, balance invariant, state machine
--
-- Assessment 03 - Double-entry ledger database
--
-- The application is not trusted to keep the books correct. These rules live
-- in PostgreSQL so that any writer - a service, a migration, a human at a
-- psql prompt - is held to the same standard.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. updated_at maintenance
-- ---------------------------------------------------------------------------

CREATE FUNCTION touch_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION touch_updated_at() IS
  'Sets updated_at on every row change so callers cannot forge it.';

CREATE TRIGGER customers_touch_updated_at
  BEFORE UPDATE ON customers
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TRIGGER accounts_touch_updated_at
  BEFORE UPDATE ON accounts
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Append-only tables
-- ---------------------------------------------------------------------------

CREATE FUNCTION forbid_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'IMMUTABLE_TABLE: % is append-only, % is not allowed', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'check_violation',
          HINT = 'Post a reversing entry instead of editing history.';
END;
$$;

COMMENT ON FUNCTION forbid_mutation() IS
  'Blocks UPDATE and DELETE on append-only tables. Reversals, not edits, fix mistakes.';

CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- In a deployed environment the application role would additionally be denied
-- UPDATE and DELETE here, so even a trigger disabled by a superuser cannot be
-- bypassed by the service account:
--   REVOKE UPDATE, DELETE ON ledger_entries, audit_log FROM fincore_app;

-- ---------------------------------------------------------------------------
-- 3. Balance invariant: debits must equal credits per transaction
-- ---------------------------------------------------------------------------

CREATE FUNCTION assert_transaction_balanced() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_transaction_id uuid;
  v_debits         numeric;
  v_credits        numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_transaction_id := OLD.transaction_id;
  ELSE
    v_transaction_id := NEW.transaction_id;
  END IF;

  SELECT COALESCE(SUM(amount) FILTER (WHERE direction = 'debit'), 0),
         COALESCE(SUM(amount) FILTER (WHERE direction = 'credit'), 0)
    INTO v_debits, v_credits
    FROM ledger_entries
   WHERE transaction_id = v_transaction_id;

  IF v_debits <> v_credits THEN
    RAISE EXCEPTION
      'UNBALANCED_TRANSACTION: transaction % has debits % and credits %',
      v_transaction_id, v_debits, v_credits
      USING ERRCODE = 'check_violation',
            HINT = 'Every posting must have equal debits and credits.';
  END IF;

  RETURN NULL;
END;
$$;

COMMENT ON FUNCTION assert_transaction_balanced() IS
  'Deferred check: the whole transaction must balance at COMMIT, not per row.';

-- DEFERRABLE INITIALLY DEFERRED lets a posting insert its debit and credit
-- lines as separate statements inside one database transaction: the check runs
-- once, at COMMIT, when the complete picture exists.
CREATE CONSTRAINT TRIGGER ledger_entries_balanced
  AFTER INSERT OR UPDATE OR DELETE ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION assert_transaction_balanced();

-- ---------------------------------------------------------------------------
-- 4. Transaction state machine
-- ---------------------------------------------------------------------------

CREATE FUNCTION enforce_transaction_status_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_allowed boolean;
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  v_allowed := CASE OLD.status
    WHEN 'pending' THEN NEW.status IN ('posted', 'failed')
    WHEN 'posted'  THEN NEW.status IN ('settled', 'reversed', 'failed')
    WHEN 'settled' THEN NEW.status = 'reversed'
    ELSE false
  END;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: % -> % on transaction %',
      OLD.status, NEW.status, OLD.id
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION enforce_transaction_status_transition() IS
  'Guards the lifecycle: pending -> posted|failed, posted -> settled|reversed|failed, settled -> reversed.';

CREATE TRIGGER transactions_status_transition
  BEFORE UPDATE OF status ON transactions
  FOR EACH ROW EXECUTE FUNCTION enforce_transaction_status_transition();

-- ---------------------------------------------------------------------------
-- 5. Read models used by services and by tests
-- ---------------------------------------------------------------------------

CREATE VIEW account_balances AS
SELECT la.id                                                AS ledger_account_id,
       la.code,
       la.name,
       la.type,
       la.currency,
       COALESCE(SUM(le.amount) FILTER (WHERE le.direction = 'debit'), 0)::numeric(20, 4)
                                                             AS debit_total,
       COALESCE(SUM(le.amount) FILTER (WHERE le.direction = 'credit'), 0)::numeric(20, 4)
                                                             AS credit_total,
       (COALESCE(SUM(le.amount) FILTER (WHERE le.direction = 'debit'), 0)
        - COALESCE(SUM(le.amount) FILTER (WHERE le.direction = 'credit'), 0))::numeric(20, 4)
                                                             AS net_debit
  FROM ledger_accounts la
  LEFT JOIN ledger_entries le ON le.ledger_account_id = la.id
 GROUP BY la.id;

COMMENT ON VIEW account_balances IS
  'Signed balances. net_debit > 0 means the account holds net debits (asset-normal). For a customer liability wallet, the customer balance is credit_total - debit_total.';

CREATE VIEW ledger_invariant_violations AS
SELECT t.id                       AS transaction_id,
       t.reference,
       COALESCE(SUM(e.amount) FILTER (WHERE e.direction = 'debit'), 0)::numeric(20, 4)
                                 AS debit_total,
       COALESCE(SUM(e.amount) FILTER (WHERE e.direction = 'credit'), 0)::numeric(20, 4)
                                 AS credit_total
  FROM transactions t
  LEFT JOIN ledger_entries e ON e.transaction_id = t.id
 WHERE t.status IN ('posted', 'settled', 'reversed')
 GROUP BY t.id, t.reference
HAVING COALESCE(SUM(e.amount) FILTER (WHERE e.direction = 'debit'), 0)
    <> COALESCE(SUM(e.amount) FILTER (WHERE e.direction = 'credit'), 0)
    OR COUNT(e.id) < 2;

COMMENT ON VIEW ledger_invariant_violations IS
  'Should always return zero rows. The reconciliation job and the test suite both assert this.';
