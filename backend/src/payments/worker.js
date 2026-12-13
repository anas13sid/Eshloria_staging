import { randomUUID } from 'node:crypto'
import { isProviderOrder, isProviderPayment } from './gateway.js'
import { attachGatewayOrder, expireOrder, orderDetails, settlePayment } from './settle.js'

async function processEvent(db, gateway, event) {
  const payment = await gateway.getPayment(event.provider_payment_ref)
  if (payment.id !== event.provider_payment_ref || payment.order_id !== event.provider_order_ref) {
    throw new Error('Razorpay webhook references do not match the payment')
  }
  let order = await orderDetails(db, 'providerId', payment.order_id)
  if (!order) {
    const gatewayOrder = await gateway.getOrder(payment.order_id)
    if (gatewayOrder.id !== payment.order_id || typeof gatewayOrder.receipt !== 'string') throw new Error('Invalid Razorpay order lookup')
    order = await orderDetails(db, 'receipt', gatewayOrder.receipt)
    // The Razorpay account can receive events for orders placed outside this checkout.
    if (!order || order.payment_mode !== gateway.mode) return
    order = await attachGatewayOrder(db, order, gatewayOrder)
  }
  if (order.payment_mode !== gateway.mode) return
  if (event.event_type === 'payment.captured' && !['captured', 'refunded'].includes(payment.status)) {
    throw new Error('Capture not visible in Razorpay yet')
  }
  await settlePayment(db, order, payment)
}

async function processInbox(db, gateway) {
  const lease = randomUUID()
  const { rows: events } = await db.query(`
    WITH candidates AS (
      SELECT id FROM payment_events WHERE payment_mode = $2 AND state = 'pending' AND next_attempt_at <= now()
        AND (lease_until IS NULL OR lease_until <= now())
      ORDER BY next_attempt_at, id LIMIT 8 FOR UPDATE SKIP LOCKED
    )
    UPDATE payment_events e SET lease_token = $1, lease_until = now() + interval '15 minutes', attempt_count = attempt_count + 1
    FROM candidates WHERE e.id = candidates.id
    RETURNING e.id, e.event_type, e.provider_order_ref, e.provider_payment_ref, e.attempt_count
  `, [lease, gateway.mode])
  for (const event of events) {
    try {
      await processEvent(db, gateway, event)
      await db.query(`
        UPDATE payment_events SET state = 'processed', processed_at = now(), lease_token = NULL, lease_until = NULL,
          last_error_code = NULL WHERE id = $1 AND lease_token = $2
      `, [event.id, lease])
    } catch {
      const failed = event.attempt_count >= 10
      await db.query(`
        UPDATE payment_events SET state = $1, next_attempt_at = now() + $2 * interval '1 second',
          lease_token = NULL, lease_until = NULL, last_error_code = 'payment_reconciliation_failed'
        WHERE id = $3 AND lease_token = $4
      `, [failed ? 'failed' : 'pending', Math.min(30 * 2 ** (event.attempt_count - 1), 900), event.id, lease])
      if (failed) console.error('Razorpay webhook exhausted retries', event.id)
    }
  }
}

async function reconcilePending(db, gateway) {
  const { rows } = await db.query(`
    SELECT o.id FROM orders o JOIN payment_orders p ON p.order_id = o.id
    WHERE o.status = 'pending' AND p.payment_mode = $1 AND p.updated_at < now() - interval '30 seconds'
    ORDER BY p.updated_at, o.id LIMIT 10
  `, [gateway.mode])
  for (const { id } of rows) {
    try {
      let order = await orderDetails(db, 'id', id)
      if (!order || order.status !== 'pending') continue
      if (!order.provider_order_ref) {
        const found = await gateway.findOrder(order.merchant_ref)
        if (found) order = await attachGatewayOrder(db, order, found)
      }
      if (order.provider_order_ref && !isProviderOrder(order.provider_order_ref)) throw new Error('Invalid saved Razorpay order')
      const payments = order.provider_order_ref ? await gateway.listPayments(order.provider_order_ref) : []
      for (const payment of payments) await settlePayment(db, order, payment)
      if (!order.hold_active && !payments.some(payment => ['captured', 'authorized'].includes(payment.status))) {
        if (order.provider_order_ref) {
          const saved = await gateway.getOrder(order.provider_order_ref)
          if (saved?.id !== order.provider_order_ref || !['created', 'attempted', 'paid'].includes(saved.status)) {
            throw new Error('Invalid Razorpay order status')
          }
          // Razorpay leaves the provider order paid after a full refund of its capture.
          const refundedCapture = payments.some(payment => payment.status === 'refunded' &&
            payment.captured === true && payment.amount === Number(order.total_paise) &&
            payment.amount_refunded === payment.amount && payment.currency === order.currency)
          if (saved.status === 'paid' && !refundedCapture) {
            throw new Error('Captured payment not visible in the order payment list yet')
          }
        }
        await expireOrder(db, order)
      }
    } catch {
      console.error('Razorpay order reconciliation failed', id)
    } finally {
      await db.query(`
        UPDATE payment_orders SET updated_at = now()
        WHERE order_id = $1 AND updated_at < now() - interval '30 seconds' AND state <> 'closed'
      `, [id])
    }
  }
}

export async function runPaymentWorker(db, gateway) {
  await processInbox(db, gateway)
  await reconcilePending(db, gateway)
}

export function startPaymentWorker(db, gateway) {
  if (!gateway) return
  let running = false
  const timer = setInterval(async () => {
    if (running) return
    running = true
    try {
      await runPaymentWorker(db, gateway)
    } catch (error) {
      console.error('Razorpay worker interrupted', error.code || error.name)
    } finally {
      running = false
    }
  }, 15000)
  timer.unref()
}
