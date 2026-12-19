import { captchaConfig, locations, verifyCaptcha } from './delivery.js'
import { charge, requestSource } from '../auth/rate-limits.js'
import { checkoutSession, extendGuestCheckout, newGuestCheckout } from '../auth/sessions.js'
import { transaction } from '../db/pool.js'
import { isUuid, jsonBody, rawBody, RequestError, sendError, sendJson } from '../http.js'
import { isProviderOrder, isProviderPayment, validSignature } from '../payments/gateway.js'
import { cancelUnpaidOrder, attachGatewayOrder, orderDetails, settlePayment } from '../payments/settle.js'
import { prepareOrder, sessionRequired } from './createOrder.js'
import { orderHistory, pageOffset } from './history.js'

async function acceptWebhook(db, req, secret, paymentMode) {
  if (!secret) throw new RequestError(503, 'Razorpay webhook is not configured.')
  const raw = await rawBody(req, 128 * 1024)
  if (!validSignature(secret, raw, req.headers['x-razorpay-signature'])) {
    throw new RequestError(401, 'Invalid webhook signature.')
  }
  const ref = req.headers['x-razorpay-event-id']
  if (typeof ref !== 'string' || !/^[\w-]{1,128}$/.test(ref)) throw new RequestError(400, 'Invalid webhook event ID.')
  let payload
  try {
    payload = JSON.parse(raw.toString('utf8'))
  } catch {
    throw new RequestError(400, 'Invalid webhook payload.')
  }
  if (!['payment.captured', 'payment.failed'].includes(payload?.event)) return
  const payment = payload.payload?.payment?.entity
  if (!isProviderOrder(payment?.order_id) || !isProviderPayment(payment?.id)) {
    throw new RequestError(400, 'Invalid webhook payment references.')
  }
  await db.query(`
    INSERT INTO payment_events(provider_event_ref, event_type, provider_order_ref, provider_payment_ref, payment_mode, event_data)
    VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (provider, provider_event_ref) DO NOTHING
  `, [ref, payload.event, payment.order_id, payment.id, paymentMode,
    { status: ['created', 'authorized', 'failed', 'captured'].includes(payment.status) ? payment.status : null }])
}

function replyWithOrder(res, order, gateway, summary) {
  const paymentModeChanged = order.status === 'pending' && gateway && order.payment_mode !== gateway.mode
  const canPay = gateway && order.payment_mode === gateway.mode &&
    order.status === 'pending' && order.hold_active && order.gateway_state === 'open' &&
    !order.payment_authorized && order.provider_order_ref
  return sendJson(res, order.status === 'pending' && !canPay ? 202 : 200, {
    receipt: order.public_id,
    status: order.status,
    paid: order.status === 'paid',
    amount: Number(order.total_paise),
    holdExpiresAt: order.hold_expires_at,
    ...(paymentModeChanged ? { paymentModeChanged: true } : {}),
    ...(canPay ? { orderId: order.provider_order_ref, key: gateway.key } : {}),
    ...summary,
  })
}

async function establishCheckoutSession(db, req) {
  return transaction(db, async client => {
    const session = await checkoutSession(client, req, { lock: true })
    if (session) {
      return session.customer_id === null && session.renew_checkout
        ? extendGuestCheckout(client, req, session.session_id)
        : null
    }
    const retryAfter = await charge(client, 'guest-checkout-source', requestSource(req), 30, 15 * 60)
    if (retryAfter) throw new RequestError(429, 'Too many checkout attempts. Please wait and try again.', { retryAfter })
    return (await newGuestCheckout(client)).cookie
  })
}

export function createOrderHandler(db, {
  gateway,
  verify = verifyCaptcha,
  webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET,
  origin = process.env.AUTH_ORIGIN || (process.env.NODE_ENV !== 'production' ? 'http://localhost:5173' : null),
} = {}) {
  return async function orders(req, res, path) {
    try {
      if (path === '/api/payments/webhook') {
        if (req.method !== 'POST') throw new RequestError(405, 'Use POST.')
        if (!gateway) throw new RequestError(503, 'Online payments are temporarily unavailable.')
        await acceptWebhook(db, req, webhookSecret, gateway.mode)
        return sendJson(res, 200, { ok: true })
      }

      if (path === '/api/checkout/config' || path.startsWith('/api/checkout/pin/')) {
        if (req.method !== 'GET') throw new RequestError(405, 'Use GET.')
        if (path === '/api/checkout/config') {
          const { siteKey, demo } = captchaConfig(gateway?.mode)
          return sendJson(res, 200, { siteKey, demo })
        }
        return sendJson(res, 200, { locations: locations(path.split('/').at(-1)) })
      }

      if (path === '/api/orders') {
        if (req.method !== 'GET') throw new RequestError(405, 'Use GET.')
        const session = await checkoutSession(db, req)
        if (!session?.customer_id) throw new RequestError(401, 'Sign in to view your account orders.', { code: 'SESSION_REQUIRED' })
        return sendJson(res, 200, await orderHistory(db, { customerId: session.customer_id, offset: pageOffset(req) }))
      }
      const cancellation = path.match(/^\/api\/orders\/([^/]+)\/cancel$/)
      if (cancellation) {
        if (req.method !== 'POST') throw new RequestError(405, 'Use POST.')
        if (!origin || req.headers.origin !== origin) throw new RequestError(403, 'Request origin is not allowed.')
        const session = await checkoutSession(db, req)
        if (!session) throw sessionRequired()
        const order = isUuid(cancellation[1]) && await orderDetails(db, 'publicId', cancellation[1], session)
        if (!order) throw new RequestError(404, 'Order not found.')
        if (!gateway) throw new RequestError(503, 'Payment verification unavailable.')
        const current = await cancelUnpaidOrder(db, gateway, order)
        return sendJson(res, 200, { receipt: current.public_id, status: current.status,
          amount: Number(current.total_paise), paymentModeChanged: current.payment_mode !== gateway.mode })
      }
      if (path.startsWith('/api/orders/')) {
        if (req.method !== 'GET') throw new RequestError(405, 'Use GET.')
        const session = await checkoutSession(db, req)
        if (!session) throw sessionRequired()
        const id = path.slice('/api/orders/'.length)
        const order = isUuid(id) && await orderDetails(db, 'publicId', id, session)
        if (!order) throw new RequestError(404, 'Order not found.')
        if (order.status !== 'paid') return replyWithOrder(res, order, gateway)

        const { rows } = await db.query(`
          SELECT sku_code, product_name, pack_label, quantity,
            unit_price_paise * quantity - discount_paise + tax_added_paise AS total_paise
          FROM order_lines WHERE order_id = $1 ORDER BY id
        `, [order.id])
        return replyWithOrder(res, order, gateway, {
          items: rows.map(line => ({
            sku: line.sku_code,
            name: line.product_name,
            size: line.pack_label,
            quantity: line.quantity,
            amount: Number(line.total_paise),
          })),
          shipping: Number(order.shipping_paise),
        })
      }

      if (req.method !== 'POST') throw new RequestError(405, 'Use POST.')
      if (!origin || req.headers.origin !== origin) throw new RequestError(403, 'Request origin is not allowed.')
      if (!gateway) throw new RequestError(503, 'Online payments are temporarily unavailable.')
      const input = await jsonBody(req)

      if (path === '/api/checkout/session') {
        const cookie = await establishCheckoutSession(db, req)
        if (cookie) res.setHeader('Set-Cookie', cookie)
        return sendJson(res, 200, { ok: true })
      }

      if (path === '/api/payments/create') {
        await verify(input.captcha, gateway.mode, origin)
        const { order, fresh } = await prepareOrder(db, req, input, gateway.mode)
        if (!fresh) return replyWithOrder(res, await orderDetails(db, 'id', order.id), gateway)
        try {
          const saved = await attachGatewayOrder(db, order, await gateway.createOrder(order))
          return replyWithOrder(res, saved, gateway)
        } catch {
          // A failed request can still have created an order at Razorpay. The worker looks up the stable receipt.
          await db.query(`
            UPDATE payment_orders SET state = 'uncertain', updated_at = now()
            WHERE order_id = $1 AND state = 'creating'
          `, [order.id])
          return replyWithOrder(res, await orderDetails(db, 'id', order.id), gateway)
        }
      }

      if (!isUuid(input.receipt) || !isProviderPayment(input.paymentId)) {
        throw new RequestError(400, 'Invalid payment reference.')
      }
      const session = await checkoutSession(db, req)
      if (!session) throw sessionRequired()
      const order = await orderDetails(db, 'publicId', input.receipt, session)
      if (!order) throw new RequestError(404, 'Order not found.')
      if (order.payment_mode !== gateway.mode) throw new RequestError(409, 'This order uses a different payment mode.')
      if (input.razorpayOrderId !== undefined &&
          (!isProviderOrder(input.razorpayOrderId) || input.razorpayOrderId !== order.provider_order_ref)) {
        throw new RequestError(400, 'The Razorpay order ID does not match this order.')
      }
      if (!order.provider_order_ref || !gateway.verifyCheckout(order.provider_order_ref, input.paymentId, input.signature)) {
        throw new RequestError(400, 'Payment signature check failed.')
      }
      const payment = await gateway.getPayment(input.paymentId)
      if (payment.id !== input.paymentId || payment.order_id !== order.provider_order_ref) {
        throw new RequestError(409, 'Payment details do not match this order.')
      }
      return replyWithOrder(res, await settlePayment(db, order, payment), null)
    } catch (error) {
      sendError(res, error)
    }
  }
}
