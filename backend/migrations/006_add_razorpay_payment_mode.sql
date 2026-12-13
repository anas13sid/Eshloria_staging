BEGIN;

SELECT pg_advisory_xact_lock(8093432);

-- All payment records created by the previous backend used Test Mode.
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS payment_mode text NOT NULL DEFAULT 'test'
  CHECK (payment_mode IN ('test', 'live'));
ALTER TABLE payment_events ADD COLUMN IF NOT EXISTS payment_mode text NOT NULL DEFAULT 'test'
  CHECK (payment_mode IN ('test', 'live'));

CREATE INDEX IF NOT EXISTS payment_events_mode_due_idx
  ON payment_events (payment_mode, next_attempt_at, id) WHERE state = 'pending';

COMMIT;
