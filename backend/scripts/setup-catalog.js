import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { PRODUCTS } from '../../frontend/src/catalog.js'

function toPaise(rupees) {
  if (typeof rupees !== 'number' || !/^\d+(\.\d{1,2})?$/.test(String(rupees))) {
    throw new Error('Expected a nonnegative price with at most two decimal places')
  }
  return Math.round(rupees * 100)
}

const schema = readFileSync(new URL('../migrations/003_create_commerce_schema.sql', import.meta.url), 'utf8')
const rows = PRODUCTS.map(({ id, name, price, mrp, ...details }) => ({
  slug: `legacy-product-${id}`,
  sku_code: `LEGACY-${id}`,
  name,
  category: details.category || 'Uncategorized',
  pack_label: details.size || 'Standard',
  price_paise: toPaise(price),
  mrp_paise: mrp == null ? null : toPaise(mrp),
  details
}))

// Stage the complete catalog before merging so duplicate source IDs fail atomically.
// Hex encoding keeps catalog text separate from SQL syntax and psql commands.
const payload = Buffer.from(JSON.stringify(rows)).toString('hex')
const sql = String.raw`
SELECT pg_advisory_lock(8093432);
SELECT to_regclass('skus') IS NULL AS apply_commerce_schema \gset
\if :apply_commerce_schema
${schema}
\endif

BEGIN;
CREATE TEMP TABLE catalog_import (
  slug text PRIMARY KEY,
  sku_code text NOT NULL UNIQUE,
  name text NOT NULL,
  category text NOT NULL,
  pack_label text NOT NULL,
  price_paise bigint NOT NULL,
  mrp_paise bigint,
  details jsonb NOT NULL
) ON COMMIT DROP;
INSERT INTO catalog_import
SELECT * FROM jsonb_populate_recordset(NULL::catalog_import,
  convert_from(decode('${payload}', 'hex'), 'UTF8')::jsonb);

WITH new_products AS (
  INSERT INTO products (slug, name, category, details)
  SELECT slug, name, category, details
  FROM catalog_import
  WHERE NOT EXISTS (SELECT 1 FROM skus WHERE code = catalog_import.sku_code)
  RETURNING id, slug
), new_skus AS (
  INSERT INTO skus (product_id, code, pack_label, price_paise, mrp_paise)
  SELECT new_products.id, sku_code, pack_label, price_paise, mrp_paise
  FROM new_products JOIN catalog_import USING (slug)
  RETURNING id
)
INSERT INTO inventory (sku_id) SELECT id FROM new_skus;
COMMIT;
`
if (!process.env.PGDATABASE) throw new Error('Set PGDATABASE to the intended database')
const result = spawnSync('psql', ['-X', '-w', '-v', 'ON_ERROR_STOP=1'], {
  input: sql, stdio: ['pipe', 'inherit', 'inherit']
})
if (result.error) throw result.error
process.exitCode = result.status ?? 1
