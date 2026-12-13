import { randomUUID } from 'node:crypto'
import { transaction } from './db/pool.js'
import { isUuid, RequestError, sendError, sendJson } from './http.js'

export async function catalogRows(db, { skuIds = [], legacyIds = [], staff = false, lock = false } = {}) {
  const codes = legacyIds.map(id => 'LEGACY-' + id)
  const filtered = skuIds.length + codes.length > 0
  const { rows } = await db.query(`
    SELECT p.id AS product_id, p.public_id AS product_uuid, p.slug, p.name, p.category, p.details, p.status,
      s.id AS sku_id, s.public_id AS sku_uuid, s.code, s.pack_label, s.price_paise, s.mrp_paise, s.sale_enabled,
      i.on_hand, i.reserved
    FROM skus s
    JOIN products p ON p.id = s.product_id
    JOIN inventory i ON i.sku_id = s.id
    WHERE ($1 OR p.status = 'published')
      AND ($2 OR s.public_id = ANY($3::uuid[]) OR s.code = ANY($4::text[]))
    ORDER BY s.id
    ${lock ? 'FOR UPDATE OF p, s, i' : ''}
  `, [staff, !filtered, skuIds, codes])
  return rows
}

export function publicProduct(row, staff = false) {
  const available = row.on_hand - row.reserved
  return {
    ...row.details,
    id: Number(/^LEGACY-(\d+)$/.exec(row.code)?.[1] ?? row.product_id),
    productId: row.product_uuid,
    skuId: row.sku_uuid,
    name: row.name,
    category: row.category,
    size: row.pack_label,
    price: Number(row.price_paise) / 100,
    mrp: row.mrp_paise === null ? null : Number(row.mrp_paise) / 100,
    availableForSale: row.status === 'published' && row.sale_enabled,
    inStock: row.status === 'published' && row.sale_enabled && available > 0,
    quantity: available,
    ...(staff ? { onHand: row.on_hand, reserved: row.reserved } : {}),
  }
}

export async function serveCatalog(db, request, response, path) {
  try {
    if (request.method !== 'GET' && request.method !== 'HEAD') throw new RequestError(405, 'Use GET.')
    const identifier = /^\/api\/products\/([^/]+)\/?$/.exec(path)?.[1]
    let data
    if (identifier) {
      const legacyId = /^[1-9]\d*$/.test(identifier) ? Number(identifier) : null
      const { rows: [row] } = await db.query(`
        SELECT s.public_id AS sku_uuid
        FROM skus s JOIN products p ON p.id = s.product_id
        WHERE p.status = 'published' AND (p.public_id::text = $1 OR s.code = $2)
        ORDER BY s.id LIMIT 1
      `, [identifier, legacyId ? 'LEGACY-' + legacyId : null])
      if (!row) throw new RequestError(404, 'Product not found.')
      const [product] = await catalogRows(db, { skuIds: [row.sku_uuid] })
      if (!product) throw new RequestError(404, 'Product not found.')
      data = publicProduct(product)
    } else {
      data = (await catalogRows(db)).map(row => publicProduct(row))
    }
    if (request.method === 'HEAD') {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      return response.end()
    }
    sendJson(response, 200, data)
  } catch (error) {
    sendError(response, error)
  }
}

export async function editSku(db, staffEmail, action, input) {
  if (!isUuid(input.skuId) && !Number.isSafeInteger(input.id)) throw new RequestError(400, 'Choose a product.')
  return transaction(db, async client => {
    const { rows: [staff] } = await client.query(`
      SELECT id FROM staff_members WHERE auth_issuer = 'eshloria-local-admin' AND auth_subject = $1
        AND role = 'manager' AND disabled_at IS NULL
    `, [staffEmail])
    if (!staff) throw new RequestError(403, 'Provision the configured admin as a catalog manager.')

    const [sku] = await catalogRows(client, {
      skuIds: isUuid(input.skuId) ? [input.skuId] : [],
      legacyIds: isUuid(input.skuId) ? [] : [input.id],
      staff: true,
      lock: true,
    })
    if (!sku) throw new RequestError(404, 'Product unavailable.')

    let change
    if (action === 'price') {
      if (!Number.isSafeInteger(input.pricePaise) || input.pricePaise < 100 ||
          (sku.mrp_paise !== null && input.pricePaise > Number(sku.mrp_paise))) {
        throw new RequestError(400, 'Price must be at least ₹1 and cannot exceed the MRP.')
      }
      await client.query('UPDATE skus SET price_paise = $1, updated_at = now() WHERE id = $2', [input.pricePaise, sku.sku_id])
      change = { pricePaise: input.pricePaise }
    } else {
      const { quantity, inStock } = input
      if (!Number.isInteger(quantity) || quantity < sku.reserved || quantity > 2147483647 || typeof inStock !== 'boolean') {
        throw new RequestError(400, 'Enter a whole stock count at least as large as the reserved quantity.')
      }
      if (inStock && sku.status !== 'published') throw new RequestError(409, 'Publish this product before enabling sales.')
      const delta = quantity - sku.on_hand
      await client.query('UPDATE inventory SET on_hand = $1, updated_at = now() WHERE sku_id = $2', [quantity, sku.sku_id])
      await client.query('UPDATE skus SET sale_enabled = $1, updated_at = now() WHERE id = $2', [inStock, sku.sku_id])
      if (delta) {
        const { rows: [movement] } = await client.query('SELECT 1 FROM stock_movements WHERE sku_id = $1 LIMIT 1', [sku.sku_id])
        await client.query(`
          INSERT INTO stock_movements(sku_id, staff_member_id, kind, on_hand_delta, reserved_delta, reason, operation_key)
          VALUES ($1, $2, $3, $4, 0, 'Admin stock count', $5)
        `, [sku.sku_id, staff.id, !movement && delta > 0 ? 'opening' : 'adjustment', delta, randomUUID()])
      }
      change = { onHand: quantity, saleEnabled: inStock }
    }
    await client.query('UPDATE products SET version = version + 1, updated_at = now() WHERE id = $1', [sku.product_id])
    await client.query(`
      INSERT INTO staff_audit(staff_member_id, action, entity_type, entity_public_id, change_summary)
      VALUES ($1, $2, 'sku', $3, $4)
    `, [staff.id, action, sku.sku_uuid, change])
  })
}
