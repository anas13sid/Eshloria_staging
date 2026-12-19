import { transaction } from '../db/pool.js'
import { isProviderOrder, isProviderPayment } from './gateway.js'

export async function orderDetails(db, match, value, session) {
  const fields = { id: 'o.id', publicId: 'o.public_id', providerId: 'p.provider_order_ref', receipt: 'p.merchant_ref' }
  const storefrontLookup = match === 'publicId'
  if (storefrontLookup && !session) return null
  const { rows: [order] } = await db.query(`
    SELECT o.*, p.id AS payment_order_id, p.provider_order_ref, p.state AS gateway_state,
      p.merchant_ref, p.payment_mode, o.hold_expires_at > now() AS hold_active,
      EXISTS (SELECT 1 FROM payments pay WHERE pay.payment_order_id = p.id AND pay.status = 'authorized') AS payment_authorized
    FROM orders o JOIN payment_orders p ON p.order_id = o.id
    WHERE ${fields[match]} = $1
    ${storefrontLookup ? 'AND (o.customer_id = $2 OR (o.customer_id IS NULL AND o.checkout_session_id = $3))' : ''}
  `, storefrontLookup ? [value, session.customer_id, session.session_id] : [value])
  return order ?? null
}

async function lockOrder(client, id) {
  await client.query('SELECT id FROM orders WHERE id = $1 FOR UPDATE', [id])
  return orderDetails(client, 'id', id)
}

export async function attachGatewayOrder(db, order, provider) {
  if (!isProviderOrder(provider?.id) || provider.receipt !== order.merchant_ref ||
      provider.amount !== Number(order.total_paise) || provider.currency !== order.currency) {
    throw new Error('Razorpay returned an order that does not match checkout')
  }
  return transaction(db, async client => {
    const current = await lockOrder(client, order.id)
    if (current.provider_order_ref && current.provider_order_ref !== provider.id) {
      throw new Error('Checkout already has a different Razorpay order')
    }
    if (!current.provider_order_ref) {
      await client.query(`
        UPDATE payment_orders SET provider_order_ref = $1, updated_at = now(),
          state = CASE WHEN state = 'closed' THEN state ELSE 'open' END WHERE id = $2
      `, [provider.id, current.payment_order_id])
    }
    return orderDetails(client, 'id', current.id)
  })
}

async function lockedInventory(client, orderId) {
  const { rows } = await client.query(`
    SELECT l.id AS line_id, l.sku_id, l.quantity, i.on_hand, i.reserved
    FROM order_lines l JOIN inventory i ON i.sku_id = l.sku_id
    WHERE l.order_id = $1 ORDER BY i.sku_id FOR UPDATE OF i
  `, [orderId])
  if (!rows.length) throw new Error('Order has no stock lines')
  return rows
}

async function moveStock(client, lines, kind, held) {
  for (const { sku_id, line_id, quantity } of lines) {
    const onHandDelta = kind === 'sale' ? -quantity : 0
    const reservedDelta = held ? -quantity : 0
    await client.query(`
      UPDATE inventory SET on_hand = on_hand + $1, reserved = reserved + $2, updated_at = now() WHERE sku_id = $3
    `, [onHandDelta, reservedDelta, sku_id])
    await client.query(`
      INSERT INTO stock_movements(sku_id, order_line_id, kind, on_hand_delta, reserved_delta, reason, operation_key)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `, [sku_id, line_id, kind, onHandDelta, reservedDelta,
      kind === 'sale' ? 'Razorpay capture' : 'Checkout hold released', kind + ':' + line_id])
  }
}

async function closeOrder(client, order, status, stockState) {
  await client.query(`
    UPDATE orders SET status = $1, stock_state = $2,
      paid_at = CASE WHEN $1 = 'paid' THEN now() ELSE NULL END, updated_at = now() WHERE id = $3
  `, [status, stockState, order.id])
  await client.query("UPDATE payment_orders SET state = 'closed', updated_at = now() WHERE id = $1", [order.payment_order_id])
}

export async function cancelUnpaidOrder(db, gateway, snapshot) {
  const id = snapshot.provider_order_ref
  if (snapshot.status !== 'pending' || snapshot.payment_mode !== gateway.mode ||
      snapshot.gateway_state !== 'open' || !isProviderOrder(id)) return snapshot

  // Keep network calls outside the stock transaction. A later capture needs review.
  const payments = await gateway.listPayments(id)
  for (const payment of payments) await settlePayment(db, snapshot, payment)
  const provider = await gateway.getOrder(id)
  const unpaid = provider?.id === id && provider.amount === Number(snapshot.total_paise) &&
    provider.currency === snapshot.currency && provider.amount_paid === 0 &&
    ['created', 'attempted'].includes(provider.status) &&
    payments.every(payment => payment.status === 'failed')

  return transaction(db, async client => {
    const order = await lockOrder(client, snapshot.id)
    if (!unpaid || order.status !== 'pending' || order.payment_authorized ||
        order.provider_order_ref !== id || order.gateway_state !== 'open') return order
    await moveStock(client, await lockedInventory(client, order.id), 'release', true)
    await closeOrder(client, order, 'cancelled', 'released')
    return orderDetails(client, 'id', order.id)
  })
}

export async function expireOrder(db, snapshot) {
  return transaction(db, async client => {
    const order = await lockOrder(client, snapshot.id)
    if (order.status !== 'pending' || order.hold_active || order.payment_authorized ||
        order.provider_order_ref !== snapshot.provider_order_ref) return
    await moveStock(client, await lockedInventory(client, order.id), 'release', true)
    await closeOrder(client, order, 'expired', 'released')
  })
}

export async function settlePayment(db, snapshot, payment) {
  if (!isProviderPayment(payment?.id) || payment.order_id !== snapshot.provider_order_ref ||
      !Number.isSafeInteger(payment.amount) || payment.amount < 0 || !/^[A-Z]{3}$/.test(payment.currency ?? '') ||
      !['created', 'authorized', 'failed', 'captured', 'refunded'].includes(payment.status)) {
    throw new Error('Invalid Razorpay payment details')
  }

  return transaction(db, async client => {
    const order = await lockOrder(client, snapshot.id)
    if (order.provider_order_ref !== payment.order_id) throw new Error('Razorpay payment belongs to a different order')
    const { rows: [existing] } = await client.query(`
      SELECT payment_order_id, status FROM payments WHERE provider_payment_ref = $1
    `, [payment.id])
    if (existing && String(existing.payment_order_id) !== String(order.payment_order_id)) {
      throw new Error('Razorpay payment is already linked to a different order')
    }
    if (['captured', 'refunded'].includes(existing?.status) ||
        (existing?.status === 'failed' && !['captured', 'refunded'].includes(payment.status)) ||
        (existing?.status === 'authorized' && payment.status === 'created')) return order

    let reviewReason = null
    if (payment.status === 'captured') {
      if (order.status === 'paid') {
        reviewReason = 'additional_capture'
      } else if (order.status === 'cancelled') {
        reviewReason = 'capture_after_cancellation'
      } else if (payment.amount !== Number(order.total_paise) || payment.currency !== order.currency) {
        reviewReason = 'amount_or_currency_mismatch'
      } else if (order.status === 'payment_review') {
        reviewReason = 'order_already_in_review'
      }

      const held = order.stock_state === 'held'
      const lines = order.status === 'paid' ? [] : await lockedInventory(client, order.id)
      if (!reviewReason && !held && lines.some(line => line.on_hand - line.reserved < line.quantity)) {
        reviewReason = 'stock_unavailable_after_expiry'
      }
      if (!reviewReason) {
        await moveStock(client, lines, 'sale', held)
        await closeOrder(client, order, 'paid', 'consumed')
      } else if (order.status !== 'paid' && order.status !== 'payment_review') {
        if (held) await moveStock(client, lines, 'release', true)
        await closeOrder(client, order, 'payment_review', 'released')
      }
    }
    // PostgreSQL records when the authoritative capture was observed.
    const stored = await client.query(`
      INSERT INTO payments(payment_order_id, provider_payment_ref, amount_paise, currency, status, review_reason, captured_at)
      VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $5 = 'captured' THEN now() ELSE NULL END)
      ON CONFLICT (provider_payment_ref) DO UPDATE SET
        status = EXCLUDED.status, amount_paise = EXCLUDED.amount_paise, currency = EXCLUDED.currency,
        review_reason = EXCLUDED.review_reason, captured_at = EXCLUDED.captured_at, updated_at = now()
      WHERE payments.payment_order_id = EXCLUDED.payment_order_id
        AND payments.status NOT IN ('captured', 'refunded') RETURNING id
    `, [order.payment_order_id, payment.id, payment.amount, payment.currency, payment.status, reviewReason])
    if (!stored.rows.length) throw new Error('Razorpay payment could not be attached to the order')
    if (payment.status === 'captured' && !reviewReason) {
      await client.query(`
        INSERT INTO email_outbox(order_id, recipient_email) VALUES ($1, $2)
        ON CONFLICT (order_id) DO NOTHING
      `, [order.id, order.receipt_email])
    }
    return orderDetails(client, 'id', order.id)
  })
}
