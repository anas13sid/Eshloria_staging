import { streetAddress } from './delivery.js'
import { createHash, randomUUID } from 'node:crypto'
import { charge, requestSource } from '../auth/rate-limits.js'
import { checkoutSession } from '../auth/sessions.js'
import { transaction } from '../db/pool.js'
import { isUuid, readEmail, RequestError } from '../http.js'
import { buildQuote, normalizeItems, publicQuote } from '../quote.js'

export const sessionRequired = () => new RequestError(401, 'Your checkout session is unavailable.', { code: 'SESSION_REQUIRED' })

function deliveryDetails(customer) {
  const address = streetAddress(customer)
  const { name, phone, pincode } = customer ?? {}
  if (typeof phone !== 'string' || !/^[6-9]\d{9}$/.test(phone)) {
    throw new RequestError(400, 'Enter a valid 10-digit Indian delivery mobile number.')
  }
  if (typeof name !== 'string' || !name.trim() || name.length > 500 ||
      typeof address !== 'string' || !address.trim() || address.length > 500 ||
      typeof pincode !== 'string' || !/^[1-9]\d{5}$/.test(pincode)) {
    throw new RequestError(400, 'Check your delivery details.')
  }
  return { name: name.trim(), address: address.trim(), phone: '+91' + phone, pincode }
}

export async function prepareOrder(db, req, input, paymentMode) {
  const key = req.headers['idempotency-key']
  if (!isUuid(key) || typeof input.quoteKey !== 'string' || !/^[a-f0-9]{64}$/.test(input.quoteKey) ||
      !Number.isSafeInteger(input.totalPaise)) {
    throw new RequestError(400, 'Review the latest quote before paying.')
  }
  const items = normalizeItems(input.items)
  const delivery = deliveryDetails(input.customer)
  const request = [
    [...items].sort((a, b) => String(a.skuId ?? a.id).localeCompare(String(b.skuId ?? b.id))),
    input.quoteKey, input.totalPaise, delivery,
  ]

  return transaction(db, async client => {
    const session = await checkoutSession(client, req, { lock: true })
    if (!session) throw sessionRequired()
    const { rows: [existing] } = await client.query(`
      SELECT o.*, p.provider_order_ref, p.state AS gateway_state, p.merchant_ref, p.payment_mode
      FROM orders o JOIN payment_orders p ON p.order_id = o.id
      WHERE o.checkout_session_id = $1 AND o.idempotency_key = $2
    `, [session.session_id, key])
    const isGuestOrder = existing ? existing.customer_id === null : session.customer_id === null
    const receiptEmail = isGuestOrder ? readEmail(input.customer?.email) : session.email
    if (!receiptEmail) {
      throw new RequestError(400, 'Enter a valid email address for your order confirmation.', { code: 'RECEIPT_EMAIL_REQUIRED' })
    }
    if (isGuestOrder) request.push(receiptEmail)
    const fingerprint = createHash('sha256').update(JSON.stringify(request)).digest()
    if (existing) {
      if (existing.payment_mode !== paymentMode) {
        throw new RequestError(409, 'Payment mode changed. Start a new checkout.', { code: 'IDEMPOTENCY_CONFLICT' })
      }
      if (!Buffer.from(existing.request_digest).equals(fingerprint)) {
        throw new RequestError(409, 'This payment request was already used for different checkout details.', { code: 'IDEMPOTENCY_CONFLICT' })
      }
      return { order: existing, fresh: false }
    }

    if (isGuestOrder) {
      const sourceWait = await charge(client, 'guest-orders-source', requestSource(req), 20, 15 * 60)
      const sessionWait = sourceWait || await charge(client, 'guest-orders-session', String(session.session_id), 5, 15 * 60)
      if (sessionWait) throw new RequestError(429, 'Too many checkout attempts. Please wait and try again.', { retryAfter: sessionWait })
    }

    // Fail before creating a gateway order if the confirmation outbox migration is missing.
    await client.query('SELECT order_id FROM email_outbox LIMIT 0')
    const quote = await buildQuote(client, items, true)
    if (input.quoteKey !== quote.quoteKey || input.totalPaise !== quote.totalPaise) {
      throw new RequestError(409, 'The price changed. Review your updated total before paying.', {
        code: 'QUOTE_CHANGED', quote: publicQuote(quote),
      })
    }
    if (quote.totalPaise < 100) throw new RequestError(400, 'The order total is too low for Razorpay.')

    const reference = randomUUID()
    const { rows: [order] } = await client.query(`
      INSERT INTO orders(public_id, customer_id, checkout_session_id, idempotency_key, request_digest, hold_expires_at,
        subtotal_paise, shipping_paise, total_paise, recipient_name, delivery_phone, address_text, pincode, receipt_email)
      VALUES ($1, $2, $3, $4, $5, now() + interval '15 minutes', $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING *
    `, [reference, session.customer_id, session.session_id, key, fingerprint, quote.subtotalPaise, quote.shippingPaise,
      quote.totalPaise, delivery.name, delivery.phone, delivery.address, delivery.pincode, receiptEmail])
    for (const line of quote.lines) {
      const { row, qty, unitPaise, unitMrpPaise, name, size } = line
      const { rows: [snapshot] } = await client.query(`
        INSERT INTO order_lines(order_id, sku_id, sku_code, product_name, pack_label, quantity, unit_price_paise, unit_mrp_paise)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id
      `, [order.id, row.sku_id, row.code, name, size, qty, unitPaise, unitMrpPaise])
      await client.query('UPDATE inventory SET reserved = reserved + $1, updated_at = now() WHERE sku_id = $2', [qty, row.sku_id])
      await client.query(`
        INSERT INTO stock_movements(sku_id, order_line_id, kind, on_hand_delta, reserved_delta, reason, operation_key)
        VALUES ($1, $2, 'reservation', 0, $3, 'Checkout reservation', $4)
      `, [row.sku_id, snapshot.id, qty, 'reserve:' + snapshot.id])
    }
    await client.query(`
      INSERT INTO payment_orders(order_id, merchant_ref, expected_paise, currency, payment_mode) VALUES ($1, $2, $3, $4, $5)
    `, [order.id, reference, order.total_paise, order.currency, paymentMode])
    return { order: { ...order, merchant_ref: reference, gateway_state: 'creating' }, fresh: true }
  })
}
