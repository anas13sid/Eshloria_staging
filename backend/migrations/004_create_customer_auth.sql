BEGIN;

SELECT pg_advisory_xact_lock(8093432);

CREATE TABLE IF NOT EXISTS auth_challenges (
  public_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id bigint NOT NULL REFERENCES sessions(id),
  email text NOT NULL CHECK (email = lower(btrim(email))),
  purpose text NOT NULL CHECK (purpose IN ('signup', 'login', 'reset')),
  code_digest bytea NOT NULL CHECK (octet_length(code_digest) = 32),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);

CREATE INDEX IF NOT EXISTS auth_challenges_session_idx ON auth_challenges (session_id, email, purpose)
  WHERE consumed_at IS NULL;
CREATE INDEX IF NOT EXISTS auth_challenges_expiry_idx ON auth_challenges (expires_at);

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  scope text NOT NULL,
  subject_digest bytea NOT NULL CHECK (octet_length(subject_digest) = 32),
  attempts integer NOT NULL CHECK (attempts > 0),
  resets_at timestamptz NOT NULL,
  PRIMARY KEY (scope, subject_digest)
);

CREATE INDEX IF NOT EXISTS auth_rate_limits_expiry_idx ON auth_rate_limits (resets_at);

COMMIT;
