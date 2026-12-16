import { RequestError } from '../http.js'

export const pageSize = 50

export function pageOffset(req) {
  const page = new URL(req.url, 'http://localhost').searchParams.get('page') ?? '1'
  if (!/^[1-9]\d{0,7}$/.test(page)) throw new RequestError(400, 'Invalid page number.')
  return (Number(page) - 1) * pageSize
}

export function pageResult(rows, size = pageSize) {
  return { items: rows.slice(0, size), hasMore: rows.length > size }
}

export async function orderHistory(db, { customerId = null, offset = 0, staff = false } = {}) {
  const size = staff && customerId === null ? 200 : pageSize
  const { rows } = await db.query(`
    WITH recent AS (
      SELECT id, public_id, customer_id, recipient_name, total_paise, status, created_at
      FROM orders WHERE customer_id = $1::bigint OR ($1 IS NULL AND $4::boolean)
      ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3
    )
    SELECT o.public_id AS reference, o.status, o.total_paise, o.created_at,
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'name', l.product_name, 'size', l.pack_label, 'quantity', l.quantity
      ) ORDER BY l.id) FROM order_lines l WHERE l.order_id = o.id), '[]'::jsonb) AS items
      ${staff ? `,
        COALESCE(c.full_name, o.recipient_name) AS customer_name,
        (SELECT p.payment_mode FROM payment_orders p WHERE p.order_id = o.id ORDER BY p.id DESC LIMIT 1) AS payment_mode,
        EXISTS (SELECT 1 FROM payment_orders p JOIN payments pay ON pay.payment_order_id = p.id
          WHERE p.order_id = o.id AND pay.review_reason IS NOT NULL) AS needs_review,
        EXISTS (SELECT 1 FROM payment_orders p JOIN payments pay ON pay.payment_order_id = p.id
          WHERE p.order_id = o.id AND pay.status = 'captured') AS has_capture
      ` : ''}
    FROM recent o
    ${staff ? 'LEFT JOIN customers c ON c.id = o.customer_id' : ''}
    ORDER BY o.created_at DESC, o.id DESC
  `, [customerId, size + 1, offset, staff])
  return pageResult(rows.map(row => ({
    reference: row.reference,
    status: row.status,
    paid: row.status === 'paid',
    total: Number(row.total_paise) / 100,
    placedAt: row.created_at,
    items: row.items,
    ...(staff ? {
      customerName: row.customer_name,
      needsReview: row.needs_review,
      paymentCaptured: row.has_capture,
      paymentMode: row.payment_mode,
    } : {}),
  })), size)
}
