BEGIN;

SELECT pg_advisory_xact_lock(8093432);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'payments'::regclass AND conname = 'payments_status_with_refunded_check'
  ) THEN
    ALTER TABLE payments DROP CONSTRAINT payments_status_check;
    ALTER TABLE payments ADD CONSTRAINT payments_status_with_refunded_check
      CHECK (status IN ('created', 'authorized', 'failed', 'captured', 'refunded'));
  END IF;
END $$;

COMMIT;
