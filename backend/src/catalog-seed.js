import { transaction } from './db/pool.js'

export async function initializeCatalog(db, { email, products, legacyPrice }) {
  if (!email) throw new Error('Set ADMIN_EMAIL to provision the existing test admin as a catalog manager.')
  await transaction(db, async client => {
    await client.query('SELECT pg_advisory_xact_lock(8093432)')
    const { rows: [staff] } = await client.query(`
      INSERT INTO staff_members (auth_issuer, auth_subject, role)
      VALUES ('eshloria-local-admin', $1, 'manager')
      ON CONFLICT (auth_issuer, auth_subject) DO NOTHING RETURNING id
    `, [email])
    const manager = staff ?? (await client.query(`
      SELECT id FROM staff_members WHERE auth_issuer = 'eshloria-local-admin' AND auth_subject = $1
        AND role = 'manager' AND disabled_at IS NULL
    `, [email])).rows[0]
    if (!manager) throw new Error('The configured admin does not have an active manager membership.')

    for (const { id, name, price, mrp, ...details } of products) {
      const slug = 'legacy-product-' + id
      const code = 'LEGACY-' + id
      const bundled = Math.round(price * 100)
      const effective = Math.round((legacyPrice(id) ?? price) * 100)
      const mrpPaise = mrp == null ? null : Math.round(mrp * 100)
      if (!Number.isSafeInteger(effective) || effective < 100 || (mrpPaise !== null && effective > mrpPaise)) {
        throw new Error('Invalid legacy catalog price for ' + code)
      }
      await client.query(`
        INSERT INTO products(slug, name, category, details, status)
        VALUES ($1, $2, $3, $4, 'published') ON CONFLICT (slug) DO NOTHING
      `, [slug, name, details.category || 'Uncategorized', details])
      await client.query(`
        INSERT INTO skus(product_id, code, pack_label, price_paise, mrp_paise)
        SELECT id, $2, $3, $4, $5 FROM products WHERE slug = $1
        ON CONFLICT (code) DO NOTHING
      `, [slug, code, details.size || 'Standard', effective, mrpPaise])
      const { rows: [sku] } = await client.query(`
        SELECT s.id, s.public_id, p.id AS product_id, p.version, p.status, s.price_paise, s.sale_enabled
        FROM skus s JOIN products p ON p.id = s.product_id WHERE s.code = $1
        FOR UPDATE OF p, s
      `, [code])
      await client.query('INSERT INTO inventory (sku_id) VALUES ($1) ON CONFLICT DO NOTHING', [sku.id])
      const { rows: [imported] } = await client.query(`
        SELECT 1 FROM staff_audit WHERE entity_public_id = $1 AND action = 'commerce_catalog_import'
        LIMIT 1
      `, [sku.public_id])
      if (imported) continue
      // An untouched draft from the old catalog seed is safe to initialize from the effective legacy price.
      if (sku.status === 'draft' && sku.version === 1 && !sku.sale_enabled && Number(sku.price_paise) === bundled) {
        await client.query("UPDATE products SET status = 'published', updated_at = now() WHERE id = $1", [sku.product_id])
        await client.query('UPDATE skus SET price_paise = $1, updated_at = now() WHERE id = $2', [effective, sku.id])
      }
      await client.query(`
        INSERT INTO staff_audit(staff_member_id, action, entity_type, entity_public_id, change_summary)
        VALUES ($1, 'commerce_catalog_import', 'sku', $2, $3)
      `, [manager.id, sku.public_id, { legacyCode: code }])
    }
  })
}
