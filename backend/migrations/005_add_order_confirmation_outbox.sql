BEGIN;

SELECT pg_advisory_xact_lock(8093432);

ALTER TABLE email_outbox
  ADD COLUMN IF NOT EXISTS order_id bigint UNIQUE REFERENCES orders(id),
  ALTER COLUMN invoice_id DROP NOT NULL;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'email_outbox'::regclass AND conname = 'email_outbox_one_document'
  ) THEN
    ALTER TABLE email_outbox ADD CONSTRAINT email_outbox_one_document
      CHECK ((order_id IS NULL) <> (invoice_id IS NULL));
  END IF;
END;
$migration$;

COMMIT;
