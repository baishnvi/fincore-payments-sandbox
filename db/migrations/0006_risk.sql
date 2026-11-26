-- ---------------------------------------------------------------------------
-- FinCore · 0006 · Risk assessment records
--
-- Assessment 06 - FastAPI risk analytics
-- Assessment 15 - Financial incident simulation
--
-- Analytics returns a deterministic score. The API stores a copy so a reviewer
-- can trace which score was shown to which operator and why.
-- ---------------------------------------------------------------------------

CREATE TABLE risk_assessments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id   uuid REFERENCES customers (id) ON DELETE SET NULL,
  actor_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
  scope         text NOT NULL CHECK (length(btrim(scope)) BETWEEN 2 AND 40),
  score         integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  band          text NOT NULL CHECK (band IN ('low', 'medium', 'high')),
  reasons       jsonb NOT NULL CHECK (jsonb_typeof(reasons) = 'array'),
  source        text NOT NULL CHECK (source IN ('analytics', 'local')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX risk_assessments_customer_idx ON risk_assessments (customer_id, created_at DESC);
CREATE INDEX risk_assessments_band_idx ON risk_assessments (band, created_at DESC);

COMMENT ON TABLE risk_assessments IS
  'Explained, rule-based risk decisions. This is not a machine-learning model and uses no real customer data.';
