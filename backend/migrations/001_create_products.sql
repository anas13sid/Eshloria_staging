CREATE TABLE IF NOT EXISTS products (
  id integer PRIMARY KEY CHECK (id > 0),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  price_paise integer NOT NULL CHECK (price_paise >= 0),
  mrp_paise integer CHECK (mrp_paise >= price_paise),
  details jsonb NOT NULL CHECK (jsonb_typeof(details) = 'object')
);

-- Identity is scoped to its issuer. Access must also require verified MFA.
CREATE TABLE IF NOT EXISTS staff_members (
  issuer text NOT NULL,
  subject text NOT NULL,
  role text NOT NULL CHECK (role IN ('manager', 'catalog_editor')),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (issuer, subject)
);
