-- ---------------------------------------------------------------------------
-- FinCore · 0003 · Identity and access
--
-- Assessment 04 - Financial identity and authorization
--
-- Design rules encoded in this file:
--   1. A password is never stored. The column only accepts a scrypt hash in the
--      documented format, so plaintext cannot be saved even by mistake.
--   2. Refresh tokens are never stored either: only their SHA-256 digest, so a
--      database leak does not hand over usable sessions.
--   3. Sessions form a family. Rotating a refresh token keeps the family;
--      reusing an old token revokes the whole family (theft detection).
--   4. Staff and customers share one users table but a customer account must be
--      linked to a customer, and a staff account must not be.
--   5. Sensitive actions can require a recent step-up authentication, recorded
--      on the session with an expiry.
-- ---------------------------------------------------------------------------

CREATE TYPE user_role AS ENUM (
  'customer',
  'support_agent',
  'operations_analyst',
  'finance_admin',
  'platform_admin'
);

CREATE TYPE user_status AS ENUM ('active', 'locked', 'disabled');

CREATE TYPE mfa_purpose AS ENUM ('login', 'step_up');

-- ---------------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------------

CREATE TABLE users (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email                text NOT NULL CHECK (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  password_hash        text NOT NULL
    CHECK (password_hash ~ '^scrypt\$[0-9]+\$[0-9]+\$[0-9]+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$'),
  role                 user_role NOT NULL,
  customer_id          uuid UNIQUE REFERENCES customers (id) ON DELETE RESTRICT,
  status               user_status NOT NULL DEFAULT 'active',
  failed_login_attempts integer NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
  locked_until         timestamptz,
  last_login_at        timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_customer_link_matches_role
    CHECK ((role = 'customer') = (customer_id IS NOT NULL))
);

CREATE UNIQUE INDEX users_email_unique ON users (lower(email));

COMMENT ON COLUMN users.password_hash IS
  'scrypt hash only. The CHECK constraint makes a plaintext password impossible to store.';

CREATE TRIGGER users_touch_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ---------------------------------------------------------------------------
-- Sessions and refresh-token rotation
-- ---------------------------------------------------------------------------

CREATE TABLE sessions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- Every token rotated from the same login shares a family_id.
  family_id           uuid NOT NULL,
  refresh_token_hash  text NOT NULL UNIQUE
    CHECK (refresh_token_hash ~ '^sha256:[0-9a-f]{64}$'),
  expires_at          timestamptz NOT NULL,
  revoked_at          timestamptz,
  revoked_reason      text CHECK (revoked_reason IS NULL OR length(revoked_reason) <= 60),
  -- Set after a successful step-up (password + MFA) for sensitive actions.
  step_up_expires_at  timestamptz,
  ip_address          inet,
  user_agent          text CHECK (user_agent IS NULL OR length(user_agent) <= 300),
  last_used_at        timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sessions_expiry_after_creation CHECK (expires_at > created_at)
);

CREATE INDEX sessions_user_idx ON sessions (user_id, created_at DESC);
CREATE INDEX sessions_family_idx ON sessions (family_id);

COMMENT ON TABLE sessions IS
  'One row per refresh token. Rotation inserts a new row and revokes the old one in the same family.';

-- ---------------------------------------------------------------------------
-- MFA challenges (simulated second factor)
-- ---------------------------------------------------------------------------

CREATE TABLE mfa_challenges (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose     mfa_purpose NOT NULL,
  code_hash   text NOT NULL CHECK (code_hash ~ '^sha256:[0-9a-f]{64}$'),
  attempts    smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  expires_at  timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mfa_challenges_expiry_after_creation CHECK (expires_at > created_at)
);

CREATE INDEX mfa_challenges_user_idx ON mfa_challenges (user_id, purpose, expires_at DESC);

COMMENT ON TABLE mfa_challenges IS
  'Simulated one-time codes. Only a keyed digest is stored, and each challenge allows five attempts.';

-- ---------------------------------------------------------------------------
-- Transaction confirmation
-- ---------------------------------------------------------------------------

ALTER TABLE transactions
  ADD COLUMN confirmed_at timestamptz,
  ADD COLUMN confirmed_by uuid REFERENCES users (id) ON DELETE RESTRICT;

ALTER TABLE transactions
  ADD CONSTRAINT transactions_confirmation_pair
  CHECK ((confirmed_at IS NULL) = (confirmed_by IS NULL));

COMMENT ON COLUMN transactions.confirmed_at IS
  'Set only by a step-up authenticated confirmation; both columns are always set together.';
