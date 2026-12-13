BEGIN;

SELECT pg_advisory_xact_lock(8093432);

CREATE TABLE customers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  public_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  full_name text NOT NULL CHECK (btrim(full_name) <> ''),
  email text UNIQUE CHECK (email = lower(btrim(email)) AND email LIKE '_%@_%'),
  phone_e164 text UNIQUE CHECK (phone_e164 ~ '^\+[1-9][0-9]{1,14}$'),
  password_hash text CHECK (length(password_hash) > 0),
  email_verified_at timestamptz,
  phone_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz,
  CHECK (email_verified_at IS NULL OR email IS NOT NULL),
  CHECK (phone_verified_at IS NULL OR phone_e164 IS NOT NULL),
  CHECK (disabled_at IS NOT NULL OR email_verified_at IS NOT NULL OR phone_verified_at IS NOT NULL)
);

CREATE TABLE sessions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id bigint REFERENCES customers(id),
  token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
  created_at timestamptz NOT NULL DEFAULT now(),
  authenticated_at timestamptz,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK ((customer_id IS NULL) = (authenticated_at IS NULL)),
  CHECK (expires_at > created_at)
);

CREATE INDEX sessions_customer_id_idx ON sessions (customer_id);
CREATE INDEX sessions_expiry_idx ON sessions (expires_at) WHERE revoked_at IS NULL;

-- Migration 001 may already have created staff_members and products.
CREATE TABLE IF NOT EXISTS staff_members (
  auth_issuer text NOT NULL,
  auth_subject text NOT NULL,
  role text NOT NULL CHECK (role IN ('manager', 'catalog_editor'))
);

ALTER TABLE staff_members
  ADD COLUMN id bigint GENERATED ALWAYS AS IDENTITY,
  ADD COLUMN public_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN disabled_at timestamptz;

DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'staff_members'::regclass AND attname = 'active' AND NOT attisdropped
  ) THEN
    UPDATE staff_members SET disabled_at = now() WHERE NOT active;
    ALTER TABLE staff_members DROP CONSTRAINT staff_members_pkey;
    ALTER TABLE staff_members RENAME COLUMN issuer TO auth_issuer;
    ALTER TABLE staff_members RENAME COLUMN subject TO auth_subject;
    ALTER TABLE staff_members DROP COLUMN active;
  END IF;
END;
$migration$;

ALTER TABLE staff_members
  ADD PRIMARY KEY (id),
  ADD UNIQUE (auth_issuer, auth_subject),
  ADD CHECK (btrim(auth_issuer) <> '' AND btrim(auth_subject) <> '');

CREATE TABLE staff_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  staff_member_id bigint NOT NULL REFERENCES staff_members(id),
  action text NOT NULL CHECK (btrim(action) <> ''),
  entity_type text NOT NULL CHECK (btrim(entity_type) <> ''),
  entity_public_id uuid NOT NULL,
  change_summary jsonb NOT NULL CHECK (jsonb_typeof(change_summary) = 'object'),
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX staff_audit_staff_idx ON staff_audit (staff_member_id, occurred_at DESC);
CREATE INDEX staff_audit_entity_idx ON staff_audit (entity_type, entity_public_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS products (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY CHECK (id > 0),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  details jsonb NOT NULL CHECK (jsonb_typeof(details) = 'object')
);

ALTER TABLE products
  ADD COLUMN public_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  ADD COLUMN slug text UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  ADD COLUMN category text CHECK (btrim(category) <> ''),
  ADD COLUMN status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'products'::regclass AND attname = 'price_paise' AND NOT attisdropped
  ) THEN
    ALTER TABLE products ALTER COLUMN id TYPE bigint;
    ALTER TABLE products ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY;
    UPDATE products SET
      slug = 'legacy-product-' || id,
      category = COALESCE(NULLIF(btrim(details->>'category'), ''), 'Uncategorized');

    PERFORM setval(
      pg_get_serial_sequence('products', 'id'),
      COALESCE(max(id), 1),
      count(*) > 0
    ) FROM products;
  END IF;
END;
$migration$;

ALTER TABLE products
  ALTER COLUMN details SET DEFAULT '{}'::jsonb,
  ALTER COLUMN slug SET NOT NULL,
  ALTER COLUMN category SET NOT NULL;

CREATE INDEX products_published_category_idx ON products (category, name) WHERE status = 'published';

CREATE TABLE skus (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  public_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  product_id bigint NOT NULL REFERENCES products(id),
  code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
  pack_label text NOT NULL CHECK (btrim(pack_label) <> ''),
  price_paise bigint NOT NULL CHECK (price_paise >= 0),
  mrp_paise bigint CHECK (mrp_paise >= price_paise),
  sale_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX skus_product_id_idx ON skus (product_id);

CREATE TABLE inventory (
  sku_id bigint PRIMARY KEY REFERENCES skus(id),
  on_hand integer NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved integer NOT NULL DEFAULT 0 CHECK (reserved BETWEEN 0 AND on_hand),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'products'::regclass AND attname = 'price_paise' AND NOT attisdropped
  ) THEN
    INSERT INTO skus (product_id, code, pack_label, price_paise, mrp_paise)
    SELECT id, 'LEGACY-' || id, COALESCE(NULLIF(btrim(details->>'size'), ''), 'Standard'),
           price_paise, mrp_paise
    FROM products;

    INSERT INTO inventory (sku_id) SELECT id FROM skus;
    ALTER TABLE products DROP COLUMN price_paise, DROP COLUMN mrp_paise;
  END IF;
END;
$migration$;

CREATE TABLE orders (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  public_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  customer_id bigint REFERENCES customers(id),
  checkout_session_id bigint NOT NULL REFERENCES sessions(id),
  idempotency_key uuid NOT NULL,
  request_digest bytea NOT NULL CHECK (octet_length(request_digest) = 32),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled', 'expired', 'payment_review')),
  stock_state text NOT NULL DEFAULT 'held' CHECK (stock_state IN ('held', 'consumed', 'released')),
  hold_expires_at timestamptz NOT NULL,
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  subtotal_paise bigint NOT NULL CHECK (subtotal_paise >= 0),
  discount_paise bigint NOT NULL DEFAULT 0 CHECK (discount_paise BETWEEN 0 AND subtotal_paise),
  shipping_paise bigint NOT NULL DEFAULT 0 CHECK (shipping_paise >= 0),
  tax_added_paise bigint NOT NULL DEFAULT 0 CHECK (tax_added_paise >= 0),
  total_paise bigint NOT NULL CHECK (total_paise >= 0),
  recipient_name text NOT NULL CHECK (btrim(recipient_name) <> ''),
  delivery_phone text NOT NULL CHECK (delivery_phone ~ '^\+91[6-9][0-9]{9}$'),
  address_text text NOT NULL CHECK (btrim(address_text) <> ''),
  pincode text NOT NULL CHECK (pincode ~ '^[1-9][0-9]{5}$'),
  receipt_email text NOT NULL CHECK (receipt_email LIKE '_%@_%'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  UNIQUE (checkout_session_id, idempotency_key),
  UNIQUE (id, total_paise, currency),
  CHECK (total_paise = subtotal_paise - discount_paise + shipping_paise + tax_added_paise),
  CHECK (hold_expires_at > created_at),
  CHECK (
    (status = 'pending' AND stock_state = 'held' AND paid_at IS NULL)
    OR (status = 'paid' AND stock_state = 'consumed' AND paid_at IS NOT NULL)
    OR (status IN ('cancelled', 'expired', 'payment_review') AND stock_state = 'released' AND paid_at IS NULL)
  )
);

CREATE INDEX orders_customer_history_idx ON orders (customer_id, created_at DESC);
CREATE INDEX orders_pending_expiry_idx ON orders (hold_expires_at) WHERE status = 'pending';

CREATE TABLE order_lines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id bigint NOT NULL REFERENCES orders(id),
  sku_id bigint NOT NULL REFERENCES skus(id),
  sku_code text NOT NULL CHECK (btrim(sku_code) <> ''),
  product_name text NOT NULL CHECK (btrim(product_name) <> ''),
  pack_label text NOT NULL CHECK (btrim(pack_label) <> ''),
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price_paise bigint NOT NULL CHECK (unit_price_paise >= 0),
  unit_mrp_paise bigint CHECK (unit_mrp_paise >= unit_price_paise),
  discount_paise bigint NOT NULL DEFAULT 0 CHECK (discount_paise BETWEEN 0 AND quantity * unit_price_paise::numeric),
  tax_included_paise bigint NOT NULL DEFAULT 0 CHECK (tax_included_paise BETWEEN 0 AND quantity * unit_price_paise::numeric - discount_paise),
  tax_added_paise bigint NOT NULL DEFAULT 0 CHECK (tax_added_paise >= 0),
  UNIQUE (order_id, sku_id),
  UNIQUE (id, sku_id)
);

CREATE INDEX order_lines_sku_id_idx ON order_lines (sku_id);

CREATE TABLE stock_movements (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku_id bigint NOT NULL REFERENCES inventory(sku_id),
  order_line_id bigint,
  staff_member_id bigint REFERENCES staff_members(id),
  kind text NOT NULL,
  on_hand_delta integer NOT NULL,
  reserved_delta integer NOT NULL,
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  operation_key text NOT NULL UNIQUE CHECK (btrim(operation_key) <> ''),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (order_line_id, sku_id) REFERENCES order_lines(id, sku_id),
  CHECK (
    (kind IN ('opening', 'receipt') AND order_line_id IS NULL AND staff_member_id IS NOT NULL AND on_hand_delta > 0 AND reserved_delta = 0)
    OR (kind = 'adjustment' AND order_line_id IS NULL AND staff_member_id IS NOT NULL AND on_hand_delta <> 0 AND reserved_delta = 0)
    OR (kind = 'reservation' AND order_line_id IS NOT NULL AND on_hand_delta = 0 AND reserved_delta > 0)
    OR (kind = 'release' AND order_line_id IS NOT NULL AND on_hand_delta = 0 AND reserved_delta < 0)
    OR (kind = 'sale' AND order_line_id IS NOT NULL AND on_hand_delta < 0 AND reserved_delta IN (0, on_hand_delta))
  )
);

CREATE INDEX stock_movements_history_idx ON stock_movements (sku_id, occurred_at DESC, id DESC);
CREATE INDEX stock_movements_order_line_idx ON stock_movements (order_line_id);
CREATE INDEX stock_movements_staff_idx ON stock_movements (staff_member_id);

CREATE TABLE payment_orders (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id bigint NOT NULL,
  provider text NOT NULL DEFAULT 'razorpay' CHECK (provider = 'razorpay'),
  provider_order_ref text CHECK (btrim(provider_order_ref) <> ''),
  merchant_ref text NOT NULL UNIQUE CHECK (btrim(merchant_ref) <> ''),
  expected_paise bigint NOT NULL CHECK (expected_paise > 0),
  currency text NOT NULL,
  state text NOT NULL DEFAULT 'creating' CHECK (state IN ('creating', 'uncertain', 'open', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (order_id, expected_paise, currency) REFERENCES orders(id, total_paise, currency),
  UNIQUE (provider, provider_order_ref),
  CHECK (state <> 'open' OR provider_order_ref IS NOT NULL)
);

CREATE UNIQUE INDEX payment_orders_one_active_idx ON payment_orders (order_id) WHERE state IN ('creating', 'uncertain', 'open');
CREATE INDEX payment_orders_order_id_idx ON payment_orders (order_id);

CREATE TABLE payments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  public_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  payment_order_id bigint NOT NULL REFERENCES payment_orders(id),
  provider_payment_ref text NOT NULL UNIQUE CHECK (btrim(provider_payment_ref) <> ''),
  amount_paise bigint NOT NULL CHECK (amount_paise >= 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status text NOT NULL CHECK (status IN ('created', 'authorized', 'failed', 'captured')),
  review_reason text,
  captured_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'captured') = (captured_at IS NOT NULL))
);

CREATE INDEX payments_payment_order_id_idx ON payments (payment_order_id);

CREATE TABLE payment_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider text NOT NULL DEFAULT 'razorpay' CHECK (provider = 'razorpay'),
  provider_event_ref text NOT NULL CHECK (btrim(provider_event_ref) <> ''),
  event_type text NOT NULL CHECK (btrim(event_type) <> ''),
  provider_order_ref text,
  provider_payment_ref text,
  event_data jsonb NOT NULL CHECK (jsonb_typeof(event_data) = 'object'),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'processed', 'failed')),
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  lease_token uuid,
  last_error_code text,
  UNIQUE (provider, provider_event_ref),
  CHECK ((lease_until IS NULL) = (lease_token IS NULL)),
  CHECK ((state = 'processed') = (processed_at IS NOT NULL))
);

CREATE INDEX payment_events_due_idx ON payment_events (next_attempt_at, id) WHERE state = 'pending';

CREATE TABLE invoices (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  public_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  order_id bigint NOT NULL UNIQUE REFERENCES orders(id),
  payment_id bigint NOT NULL UNIQUE REFERENCES payments(id),
  invoice_number text NOT NULL UNIQUE CHECK (btrim(invoice_number) <> ''),
  issued_at timestamptz NOT NULL DEFAULT now(),
  document_snapshot jsonb NOT NULL CHECK (jsonb_typeof(document_snapshot) = 'object'),
  pdf_object_key text
);

CREATE FUNCTION check_invoice_payment() RETURNS trigger
LANGUAGE plpgsql AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM payments
    JOIN payment_orders ON payment_orders.id = payments.payment_order_id
    JOIN orders ON orders.id = payment_orders.order_id
    WHERE payments.id = NEW.payment_id
      AND orders.id = NEW.order_id
      AND orders.status = 'paid'
      AND payments.status = 'captured'
      AND payments.amount_paise = payment_orders.expected_paise
      AND payments.currency = payment_orders.currency
  ) THEN
    RAISE EXCEPTION 'Invoice requires a matching captured payment for the paid order'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER invoices_check_payment
  BEFORE INSERT OR UPDATE OF order_id, payment_id ON invoices
  FOR EACH ROW EXECUTE FUNCTION check_invoice_payment();

CREATE TABLE email_outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invoice_id bigint NOT NULL UNIQUE REFERENCES invoices(id),
  delivery_key uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  recipient_email text NOT NULL CHECK (recipient_email LIKE '_%@_%'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  lease_token uuid,
  provider_message_ref text,
  last_error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  CHECK ((lease_until IS NULL) = (lease_token IS NULL)),
  CHECK ((status = 'sent') = (sent_at IS NOT NULL))
);

CREATE INDEX email_outbox_due_idx ON email_outbox (next_attempt_at, id) WHERE status = 'pending';

COMMIT;
