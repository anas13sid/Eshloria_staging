import { isUuid, RequestError } from './http.js'
import { orderHistory, pageOffset, pageResult, pageSize } from './orders/history.js'

export async function adminRecords(db, req, action) {
  if (action === 'customers') {
    const { rows } = await db.query(`
      SELECT public_id AS id, full_name AS name, email
      FROM customers ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2
    `, [pageSize + 1, pageOffset(req)])
    return pageResult(rows)
  }

  if (action.startsWith('customers/')) {
    const id = action.slice('customers/'.length)
    const customer = isUuid(id) && (await db.query(`
      SELECT id, full_name AS name, email, phone_e164 AS phone, created_at AS "joinedAt",
        email_verified_at IS NOT NULL AS "emailVerified",
        phone_verified_at IS NOT NULL AS "phoneVerified",
        disabled_at IS NOT NULL AS disabled
      FROM customers WHERE public_id = $1
    `, [id])).rows[0]
    if (!customer) throw new RequestError(404, 'Customer not found.')
    const { id: customerId, ...profile } = customer
    const orders = await orderHistory(db, { customerId, offset: pageOffset(req), staff: true })
    return { customer: { id, ...profile }, orders }
  }

  const id = action.slice('orders/'.length)
  const order = isUuid(id) && (await db.query(`
    SELECT o.id, o.recipient_name AS "recipientName", o.receipt_email AS email, o.delivery_phone AS phone,
      o.address_text AS address, o.pincode, o.paid_at AS "paidAt",
      c.public_id AS "customerId",
      o.subtotal_paise, o.discount_paise, o.shipping_paise, o.tax_added_paise
    FROM orders o LEFT JOIN customers c ON c.id = o.customer_id WHERE o.public_id = $1
  `, [id])).rows[0]
  if (!order) throw new RequestError(404, 'Order not found.')
  const { id: orderId, subtotal_paise, discount_paise, shipping_paise, tax_added_paise, ...delivery } = order
  const { rows: lines } = await db.query(`
    SELECT sku_code, product_name, pack_label, quantity, unit_price_paise,
      quantity * unit_price_paise - discount_paise + tax_added_paise AS total_paise
    FROM order_lines WHERE order_id = $1 ORDER BY id
  `, [orderId])
  return {
    ...delivery,
    subtotal: Number(subtotal_paise) / 100,
    discount: Number(discount_paise) / 100,
    shipping: Number(shipping_paise) / 100,
    tax: Number(tax_added_paise) / 100,
    lines: lines.map(line => ({
      sku: line.sku_code, name: line.product_name, size: line.pack_label, quantity: line.quantity,
      unitPrice: Number(line.unit_price_paise) / 100, total: Number(line.total_paise) / 100,
    })),
  }
}
