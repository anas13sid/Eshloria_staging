import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { test } from 'node:test'
import { admin } from '../src/admin.js'
import { currentCustomer, newGuest, signIn } from '../src/auth/sessions.js'
import { editSku } from '../src/catalog.js'
import { initializeCatalog } from '../src/catalog-seed.js'
import { createOrderHandler } from '../src/orders/routes.js'
import { razorpayGateway, validSignature } from '../src/payments/gateway.js'
import { runPaymentWorker } from '../src/payments/worker.js'
import { buildQuote } from '../src/quote.js'
import { runOrderEmailWorker } from '../src/email/worker.js'
import { database } from './support/database.js'

const origin = 'http://localhost:5173'
const secret = 'fixture-webhook-signing-key'
const checkoutSecret = 'fixture-checkout-signing-key'
const email = 'manager@example.com'
const delivery = { name: 'Test shopper', house: '42', locality: 'Example Road', city: 'Nagpur', postOffice: 'Nagpur', district: 'Nagpur', state: 'Maharashtra', phone: '9876500000', pincode: '440001' }
const sign = (key, value) => createHmac('sha256', key).update(value).digest('hex')

function call(handler, path, { cookie, data, raw, headers = {}, method = 'POST' } = {}) {
  const req = Readable.from(raw || data ? [Buffer.from(raw ?? JSON.stringify(data))] : [])
  req.method = method
  req.url = path
  req.headers = { origin, 'content-type': 'application/json', cookie, ...headers }
  req.socket = { remoteAddress: '127.0.0.1' }
  const result = { headers: {} }
  const res = {
    setHeader(name, value) { result.headers[name] = value },
    writeHead(status, headers) {
      result.status = status
      Object.assign(result.headers, headers)
    },
    end(body) { result.data = JSON.parse(body) },
  }
  return handler(req, res, path).then(() => result)
}

test('Razorpay checkout settles persisted PostgreSQL orders', async t => {
  const db = await database(t)
  await db.query(await readFile(new URL('../migrations/003_create_commerce_schema.sql', import.meta.url), 'utf8'))
  await db.query(await readFile(new URL('../migrations/004_create_customer_auth.sql', import.meta.url), 'utf8'))
  const outboxMigration = await readFile(new URL('../migrations/005_add_order_confirmation_outbox.sql', import.meta.url), 'utf8')
  await db.query(outboxMigration)
  await db.query(outboxMigration)
  await db.query(`
    INSERT INTO payment_events (provider_event_ref, event_type, event_data)
    VALUES ('pre-migration-event', 'payment.failed', '{}')
  `)
  const paymentModeMigration = await readFile(new URL('../migrations/006_add_razorpay_payment_mode.sql', import.meta.url), 'utf8')
  await db.query(paymentModeMigration)
  await db.query(paymentModeMigration)
  const refundMigration = await readFile(new URL('../migrations/007_allow_refunded_payment_attempts.sql', import.meta.url), 'utf8')
  await db.query(refundMigration)
  await db.query(refundMigration)
  const { rows: [historical] } = await db.query("DELETE FROM payment_events WHERE provider_event_ref = 'pre-migration-event' RETURNING payment_mode")
  assert.equal(historical.payment_mode, 'test')
  const seed = { email, products: [{ id: 1, name: 'Lumevia', price: 470, mrp: 500, size: '60 ml' }], legacyPrice: () => 40 }
  await initializeCatalog(db, seed)
  const { rows: [sku] } = await db.query('SELECT * FROM skus WHERE code = $1', ['LEGACY-1'])
  assert.equal(Number(sku.price_paise), 4000)
  assert.equal(sku.sale_enabled, false)
  await editSku(db, email, 'inventory', { skuId: sku.public_id, quantity: 1, inStock: true })
  await initializeCatalog(db, { ...seed, legacyPrice: () => 30 })
  const { rows: [updatedSku] } = await db.query('SELECT * FROM skus WHERE code = $1', ['LEGACY-1'])
  assert.equal(Number(updatedSku.price_paise), 4000)
  assert.equal(updatedSku.sale_enabled, true)
  const items = [{ skuId: sku.public_id, qty: 1 }]

  async function shopper(email) {
    const { rows: [customer] } = await db.query(`
      INSERT INTO customers(full_name,email,email_verified_at) VALUES ('Shopper',$1,now()) RETURNING *
    `, [email])
    const guest = await newGuest(db)
    const session = await signIn(db, customer, guest.id)
    return session.cookie.split(';')[0]
  }
  const first = await shopper('first@example.com')
  const second = await shopper('second@example.com')

  const providerOrders = new Map()
  const providerPayments = new Map()
  let uncertain = false
  let creates = 0
  const gateway = {
    mode: 'test',
    key: 'rzp_test_fixture',
    verifyCheckout: (id, payment, signature) => validSignature(checkoutSecret, id + '|' + payment, signature),
    async createOrder(order) {
      creates++
      const provider = { id: 'order_Fixture' + creates, amount_paid: 0, receipt: order.merchant_ref, amount: Number(order.total_paise), currency: 'INR', status: 'created' }
      providerOrders.set(provider.id, provider)
      if (uncertain) throw new Error('Simulated gateway timeout after order creation')
      return provider
    },
    getOrder: async id => providerOrders.get(id),
    findOrder: async receipt => [...providerOrders.values()].find(order => order.receipt === receipt),
    getPayment: async id => providerPayments.get(id),
    listPayments: async id => [...providerPayments.values()].filter(payment => payment.order_id === id),
  }
  const handler = createOrderHandler(db, { verify: async () => {}, gateway, webhookSecret: secret, origin })
  const create = (cookie, data, key = randomUUID()) => call(handler, '/api/payments/create', {
    cookie, data, headers: { 'idempotency-key': key },
  })
  const getOrder = (cookie, receipt) => call(handler, '/api/orders/' + receipt, { cookie, method: 'GET' })
  const quote = async () => {
    const { quoteKey, totalPaise } = await buildQuote(db, items)
    return { items, quoteKey, totalPaise, customer: delivery }
  }
  const eventFor = (payment, event = 'payment.captured') => JSON.stringify({ event, payload: { payment: { entity: payment } } }, null, 2)
  const webhook = (raw, id, signature = sign(secret, raw)) => call(handler, '/api/payments/webhook', {
    raw, headers: { 'x-razorpay-event-id': id, 'x-razorpay-signature': signature },
  })
  const inventory = async () => (await db.query('SELECT on_hand,reserved FROM inventory WHERE sku_id = $1', [sku.id])).rows[0]

  await t.test('validates ownership and quantity, reprices, and reuses the order on retry', async () => {
    const accepted = await quote()
    assert.equal(accepted.totalPaise, 4000)
    assert.equal((await create(undefined, accepted)).status, 401)
    assert.equal((await create(first, { ...accepted, customer: { ...delivery, phone: '123' } })).status, 400)
    await editSku(db, email, 'price', { skuId: sku.public_id, pricePaise: 4100 })
    const changed = await create(first, accepted)
    assert.equal(changed.status, 409)
    assert.equal(changed.data.quote.totalPaise, 4100)
    assert.equal(creates, 0)
    const input = await quote()
    const key = randomUUID()
    const otherKey = randomUUID()
    const [primary, primaryRetry, alternate] = await Promise.all([
      create(first, input, key), create(first, input, key), create(second, input, otherKey),
    ])
    assert.equal(primary.data.receipt, primaryRetry.data.receipt)
    assert.notEqual(Boolean(primary.data.receipt), Boolean(alternate.data.receipt))
    const [winner, winnerKey, loser, reference] = primary.data.receipt
      ? [first, key, second, primary.data.receipt]
      : [second, otherKey, first, alternate.data.receipt]
    assert.equal((await create(winner, input, winnerKey)).data.receipt, reference)
    assert.equal(creates, 1)
    assert.equal((await create(winner, { ...input, customer: { ...delivery, pincode: '440002', postOffice: 'Nagpur City' } }, winnerKey)).data.code, 'IDEMPOTENCY_CONFLICT')
    assert.deepEqual(await inventory(), { on_hand: 1, reserved: 1 })
    const { receipt, orderId } = (await getOrder(winner, reference)).data
    assert.equal((await getOrder(loser, receipt)).status, 404)
    const payment = { id: 'pay_Fixture1', order_id: orderId, amount: 4100, currency: 'INR', status: 'captured' }
    const raw = eventFor(payment)
    providerPayments.set(payment.id, payment)
    assert.equal((await webhook(raw, 'test-1', sign(secret, JSON.stringify(JSON.parse(raw))))).status, 401)
    assert.equal((await webhook(raw, 'test-1')).status, 200)
    assert.equal((await webhook(raw, 'test-1')).status, 200)
    const pending = await getOrder(winner, receipt)
    assert.equal(pending.data.status, 'pending')
    assert.equal(pending.data.items, undefined)
    assert.equal((await db.query('SELECT id FROM email_outbox')).rows.length, 0)
    await runPaymentWorker(db, gateway)
    const confirmed = await getOrder(winner, receipt)
    assert.equal(confirmed.data.status, 'paid')
    assert.equal(confirmed.data.amount, 4100)
    assert.equal(confirmed.data.shipping, 0)
    assert.deepEqual(confirmed.data.items, [{ sku: 'LEGACY-1', name: 'Lumevia', size: '60 ml', quantity: 1, amount: 4100 }])
    assert.equal(confirmed.data.receipt_email, undefined)
    assert.equal((await getOrder(loser, receipt)).status, 404)
    const verify = { receipt, paymentId: payment.id, signature: sign(checkoutSecret, orderId + '|' + payment.id) }
    assert.equal((await call(handler, '/api/payments/verify', { cookie: winner, data: { ...verify, signature: 'bad' } })).status, 400)
    assert.equal((await call(handler, '/api/payments/verify', { cookie: winner, data: verify })).data.paid, true)
    assert.deepEqual(await inventory(), { on_hand: 0, reserved: 0 })
    assert.equal((await db.query('SELECT id FROM payment_events')).rows.length, 1)
    const delayedFailure = { ...payment, status: 'failed' }
    providerPayments.set(payment.id, delayedFailure)
    await webhook(eventFor(delayedFailure, 'payment.failed'), 'test-delayed-failure')
    await runPaymentWorker(db, gateway)
    assert.equal((await getOrder(winner, receipt)).data.status, 'paid')
    assert.deepEqual(await inventory(), { on_hand: 0, reserved: 0 })
    assert.equal((await db.query("SELECT id FROM stock_movements WHERE kind = 'sale'")).rows.length, 1)
    assert.equal((await db.query('SELECT amount_paise FROM payments')).rows[0].amount_paise.toString(), '4100')

    const { rows: queued } = await db.query(`
      SELECT e.recipient_email, e.status FROM email_outbox e JOIN orders o ON o.id = e.order_id
      WHERE o.public_id = $1
    `, [receipt])
    assert.deepEqual(queued, [{ recipient_email: winner === first ? 'first@example.com' : 'second@example.com', status: 'pending' }])
    const messages = []
    await runOrderEmailWorker(db, async message => {
      messages.push(message)
      throw Object.assign(new Error('Simulated SMTP timeout'), { code: 'ETIMEDOUT' })
    })
    const { rows: [retry] } = await db.query('SELECT status, attempt_count, last_error_code FROM email_outbox')
    assert.deepEqual(retry, { status: 'pending', attempt_count: 1, last_error_code: 'ETIMEDOUT' })
    await db.query("UPDATE email_outbox SET next_attempt_at = now(), lease_until = now() - interval '1 second', lease_token = $1", [randomUUID()])
    const send = async message => {
      messages.push(message)
      return { accepted: [message.to], messageId: message.messageId }
    }
    await runOrderEmailWorker(db, send)
    await runOrderEmailWorker(db, send)
    assert.equal(messages.length, 2)
    assert.equal(messages[0].messageId, messages[1].messageId)
    assert.equal(messages[1].to, queued[0].recipient_email)
    assert.match(messages[1].html, /Thank you for your order/)
    assert.match(messages[1].subject, /^\[Test Mode\]/)
    assert.match(messages[1].text, /Total paid: ₹41.00/)
    assert.match(messages[1].text, new RegExp(receipt))
    assert.equal((await db.query('SELECT status FROM email_outbox')).rows[0].status, 'sent')

  })

  await t.test('recovers uncertain creation and releases an expired hold before handling a late capture', async () => {
    await editSku(db, email, 'inventory', { skuId: sku.public_id, quantity: 1, inStock: true })
    uncertain = true
    const input = await quote()
    const placed = await create(first, input)
    assert.equal(placed.status, 202)
    const receipt = placed.data.receipt
    assert.equal(placed.data.orderId, undefined)
    await db.query("UPDATE payment_orders SET updated_at = now() - interval '1 minute' WHERE merchant_ref = $1", [receipt])
    await runPaymentWorker(db, gateway)
    const { orderId } = (await getOrder(first, receipt)).data
    assert.ok(orderId)
    assert.equal(creates, 2)
    await db.query("UPDATE orders SET created_at = now() - interval '2 hours', hold_expires_at = now() - interval '1 minute' WHERE public_id = $1", [receipt])
    await db.query("UPDATE payment_orders SET updated_at = now() - interval '1 minute' WHERE merchant_ref = $1", [receipt])
    await runPaymentWorker(db, gateway)
    assert.equal((await getOrder(first, receipt)).data.status, 'expired')
    assert.deepEqual(await inventory(), { on_hand: 1, reserved: 0 })

    uncertain = false
    const next = await create(second, await quote())
    assert.equal(next.status, 200)
    const late = { id: 'pay_FixtureLate', order_id: orderId, amount: input.totalPaise, currency: 'INR', status: 'captured' }
    providerPayments.set(late.id, late)
    await webhook(eventFor(late), 'test-late')
    await runPaymentWorker(db, gateway)
    assert.equal((await getOrder(first, receipt)).data.status, 'payment_review')
    const reviewMail = await db.query('SELECT e.id FROM email_outbox e JOIN orders o ON e.order_id = o.id WHERE o.public_id = $1', [receipt])
    assert.equal(reviewMail.rows.length, 0)
    assert.equal((await getOrder(second, next.data.receipt)).data.status, 'pending')
    assert.deepEqual(await inventory(), { on_hand: 1, reserved: 1 })
    const { rows: [payment] } = await db.query('SELECT status, review_reason FROM payments WHERE provider_payment_ref = $1', [late.id])
    assert.deepEqual(payment, { status: 'captured', review_reason: 'stock_unavailable_after_expiry' })
  })

  await t.test('flags a mismatched capture and settles a subsequent valid browser callback once', async () => {
    const { rows: [reserved] } = await db.query(`
      SELECT o.public_id, o.total_paise, p.provider_order_ref FROM orders o
      JOIN payment_orders p ON p.order_id = o.id WHERE o.status = 'pending'
    `)
    const mismatch = { id: 'pay_Mismatch', order_id: reserved.provider_order_ref, currency: 'INR', amount: Number(reserved.total_paise) - 1, status: 'captured' }
    providerPayments.set(mismatch.id, mismatch)
    await webhook(eventFor(mismatch), 'test-mismatch')
    await db.query("UPDATE payment_events SET lease_token = $1, lease_until = now() - interval '1 second' WHERE provider_event_ref = 'test-mismatch'", [randomUUID()])
    await runPaymentWorker(db, gateway)
    assert.equal((await getOrder(second, reserved.public_id)).data.status, 'payment_review')
    assert.deepEqual(await inventory(), { on_hand: 1, reserved: 0 })

    const placed = await create(first, await quote())
    const { receipt, orderId, amount } = placed.data
    const payment = { id: 'pay_BrowserCapture', order_id: orderId, currency: 'INR', amount, status: 'captured' }
    providerPayments.set(payment.id, payment)
    const data = {
      receipt, paymentId: payment.id, razorpayOrderId: orderId,
      signature: sign(checkoutSecret, orderId + '|' + payment.id),
    }
    assert.equal((await call(handler, '/api/payments/verify', { cookie: second, data })).status, 404)
    const mismatchResult = await call(handler, '/api/payments/verify', {
      cookie: first, data: { ...data, razorpayOrderId: 'order_WrongOrder' },
    })
    assert.equal(mismatchResult.status, 400)
    assert.match(mismatchResult.data.error, /Razorpay order ID/)
    assert.equal((await getOrder(first, receipt)).data.status, 'pending')
    assert.equal((await call(handler, '/api/payments/verify', { cookie: first, data })).data.status, 'paid')
    await webhook(eventFor(payment), 'test-browser-capture')
    await runPaymentWorker(db, gateway)
    assert.deepEqual(await inventory(), { on_hand: 0, reserved: 0 })
    assert.equal((await db.query("SELECT id FROM stock_movements WHERE kind = 'sale'")).rows.length, 2)
  })
  await t.test('keeps Live Mode checkout, verification, webhooks and reconciliation separate', async liveTest => {
    await editSku(db, email, 'inventory', { skuId: sku.public_id, quantity: 2, inStock: true })
    const input = await quote()
    const testKey = randomUUID()
    const { data: testOrder } = await create(first, input, testKey)
    const testPayment = { id: 'pay_PendingTest', order_id: testOrder.orderId, currency: 'INR', amount: testOrder.amount, status: 'captured' }
    providerPayments.set(testPayment.id, testPayment)
    assert.equal((await webhook(eventFor(testPayment), 'event-test-cutover')).status, 200)
    await db.query("UPDATE payment_orders SET updated_at = now() - interval '1 minute' WHERE merchant_ref = $1", [testOrder.receipt])

    const liveSecret = 'fixture-live-webhook-secret'
    const liveGateway = { ...gateway, mode: 'live', key: 'rzp_live_fixture' }
    const live = createOrderHandler(db, { verify: async () => {}, gateway: liveGateway, webhookSecret: liveSecret, origin })
    const liveCreate = key => call(live, '/api/payments/create', { cookie: first, data: input, headers: { 'idempotency-key': key } })
    assert.equal((await liveCreate(testKey)).data.code, 'IDEMPOTENCY_CONFLICT')
    const otherMode = await call(live, '/api/orders/' + testOrder.receipt, { cookie: first, method: 'GET' })
    assert.equal(otherMode.data.orderId, undefined)
    assert.equal(otherMode.data.paymentModeChanged, true)
    assert.equal((await call(live, '/api/payments/verify', {
      cookie: first, data: { receipt: testOrder.receipt, paymentId: testPayment.id },
    })).status, 409)

    const { data: liveOrder } = await liveCreate(randomUUID())
    assert.equal(liveOrder.key, 'rzp_live_fixture')
    const livePayment = { ...testPayment, id: 'pay_LiveCapture', order_id: liveOrder.orderId }
    providerPayments.set(livePayment.id, livePayment)
    const raw = eventFor(livePayment)
    const liveWebhook = signature => call(live, '/api/payments/webhook', {
      raw, headers: { 'x-razorpay-event-id': 'event-live-cutover', 'x-razorpay-signature': signature },
    })
    assert.equal((await liveWebhook(sign(secret, raw))).status, 401)
    assert.equal((await liveWebhook(sign(liveSecret, raw))).status, 200)
    await runPaymentWorker(db, liveGateway)
    const { rows } = await db.query(`
      SELECT p.payment_mode, o.status FROM payment_orders p JOIN orders o ON o.id = p.order_id
      WHERE o.public_id IN ($1, $2) ORDER BY p.payment_mode
    `, [liveOrder.receipt, testOrder.receipt])
    assert.deepEqual(rows, [{ payment_mode: 'live', status: 'paid' }, { payment_mode: 'test', status: 'pending' }])
    const { rows: [testEvent] } = await db.query("SELECT state, attempt_count FROM payment_events WHERE provider_event_ref = 'event-test-cutover'")
    assert.deepEqual(testEvent, { state: 'pending', attempt_count: 0 })
    assert.deepEqual(await inventory(), { on_hand: 1, reserved: 1 })
    const sent = []
    await runOrderEmailWorker(db, async message => {
      sent.push(message)
      return { accepted: [message.to] }
    })
    const confirmation = sent.find(message => message.text.includes(liveOrder.receipt))
    assert.equal(confirmation?.subject, 'Your Eshloria order is confirmed')

    await liveTest.test('releases expired stock after a refund without fulfilling the order', async () => {
      await editSku(db, email, 'inventory', { skuId: sku.public_id, quantity: 3, inStock: true })
      for (const captured of [false, true]) {
        const { data: placed } = await call(live, '/api/payments/create', {
          cookie: first, data: await quote(), headers: { 'idempotency-key': randomUUID() },
        })
        const payment = {
          id: captured ? 'pay_RefundedCapture' : 'pay_RefundedAuthorization',
          order_id: placed.orderId, amount: placed.amount, currency: 'INR', status: 'authorized',
        }
        providerPayments.set(payment.id, payment)
        const verification = {
          receipt: placed.receipt, paymentId: payment.id,
          signature: sign(checkoutSecret, placed.orderId + '|' + payment.id),
        }
        assert.equal((await call(live, '/api/payments/verify', { cookie: first, data: verification })).data.status, 'pending')
        const { rows: [authorized] } = await db.query('SELECT status FROM payments WHERE provider_payment_ref = $1', [payment.id])
        assert.equal(authorized.status, 'authorized')

        providerOrders.get(placed.orderId).status = captured ? 'paid' : 'attempted'
        providerPayments.set(payment.id, { ...payment, status: 'refunded', captured, amount_refunded: payment.amount })
        if (captured) {
          const delayed = eventFor(payment)
          assert.equal((await call(live, '/api/payments/webhook', {
            raw: delayed, headers: {
              'x-razorpay-event-id': 'event-capture-after-refund', 'x-razorpay-signature': sign(liveSecret, delayed),
            },
          })).status, 200)
        }
        await db.query("UPDATE orders SET created_at = now() - interval '2 hours', hold_expires_at = now() - interval '1 minute' WHERE public_id = $1", [placed.receipt])
        await db.query("UPDATE payment_orders SET updated_at = now() - interval '1 minute' WHERE merchant_ref = $1", [placed.receipt])
        await runPaymentWorker(db, liveGateway)
        const { rows: [settled] } = await db.query(`
          SELECT o.status, o.stock_state, p.status AS payment_status, e.id AS email_id
          FROM orders o JOIN payment_orders po ON po.order_id = o.id
          JOIN payments p ON p.payment_order_id = po.id LEFT JOIN email_outbox e ON e.order_id = o.id
          WHERE o.public_id = $1
        `, [placed.receipt])
        assert.deepEqual(settled, { status: 'expired', stock_state: 'released', payment_status: 'refunded', email_id: null })
        assert.deepEqual(await inventory(), { on_hand: 3, reserved: 1 })
        providerPayments.set(payment.id, { ...payment, status: 'captured' })
        assert.equal((await call(live, '/api/payments/verify', { cookie: first, data: verification })).data.status, 'expired')
      }
      const { rows: [event] } = await db.query("SELECT state FROM payment_events WHERE provider_event_ref = 'event-capture-after-refund'")
      assert.equal(event.state, 'processed')
    })

    await liveTest.test('shows stored order details to staff and limits customer history to the signed-in buyer', async staffTest => {
      const previous = { ADMIN_EMAIL: process.env.ADMIN_EMAIL, ADMIN_PASSWORD: process.env.ADMIN_PASSWORD }
      Object.assign(process.env, { ADMIN_EMAIL: email, ADMIN_PASSWORD: 'admin-fixture-password' })
      staffTest.after(() => {
        for (const [key, value] of Object.entries(previous)) {
          if (value === undefined) delete process.env[key]
          else process.env[key] = value
        }
      })
      const staff = (req, res, path) => admin(db, req, res, path.slice('/api/admin/'.length))
      const getStaff = (action, cookie) => call(staff, '/api/admin/' + action, { method: 'GET', cookie })
      const orderPath = 'orders/' + liveOrder.receipt
      assert.equal((await getStaff(orderPath, first)).status, 401)
      assert.equal((await getStaff('customers')).status, 401)
      const login = await call(staff, '/api/admin/login', {
        data: { email, password: process.env.ADMIN_PASSWORD }, headers: { 'x-staff-request': '1' },
      })
      assert.equal(login.status, 200)
      const staffCookie = login.headers['Set-Cookie'].split(';')[0]
      const { data: panel } = await getStaff('panel', staffCookie)
      const summary = panel.orders.find(order => order.reference === liveOrder.receipt)
      assert.deepEqual(summary.items, [{ name: 'Lumevia', size: '60 ml', quantity: 1 }])
      assert.equal(summary.customerName, 'Shopper')
      assert.equal(summary.total, liveOrder.amount / 100)
      assert.equal(summary.paid, true)
      assert.equal(summary.address, undefined)
      const { data: detail } = await getStaff(orderPath, staffCookie)
      assert.equal(detail.address, '42, Example Road, Nagpur, Nagpur PO, Nagpur district, Maharashtra')
      assert.equal(detail.phone, '+91' + delivery.phone)
      assert.equal(detail.lines[0].unitPrice, summary.total)
      assert.equal(detail.id, undefined)
      const { data: directory } = await getStaff('customers', staffCookie)
      const buyer = directory.items.find(customer => customer.email === 'first@example.com')
      assert.equal(buyer.id, detail.customerId)
      const { data: profile } = await getStaff('customers/' + buyer.id, staffCookie)
      assert.equal(profile.customer.emailVerified, true)
      assert.ok(profile.orders.items.some(order => order.reference === liveOrder.receipt))
      assert.equal(profile.customer.password_hash, undefined)

      const getHistory = cookie => call(live, '/api/orders', { method: 'GET', cookie })
      assert.equal((await getHistory()).status, 401)
      const customerOrder = (await getHistory(first)).data.items.find(order => order.reference === liveOrder.receipt)
      assert.deepEqual(customerOrder.items, summary.items)
      assert.equal(customerOrder.customerName, undefined)
      assert.equal(customerOrder.paymentMode, undefined)
      assert.ok(!(await getHistory(second)).data.items.some(order => order.reference === liveOrder.receipt))
    })
  })

  await t.test('lets guests pay and receive a receipt while keeping orders private to the checkout session', async () => {
    const { reserved } = await inventory()
    await editSku(db, email, 'inventory', { skuId: sku.public_id, quantity: reserved + 1, inStock: true })
    const start = (cookie, headers) => call(handler, '/api/checkout/session', { cookie, headers, data: {} })
    assert.equal((await start(undefined, { origin: 'https://other.example' })).status, 403)
    assert.equal((await start(first)).headers['Set-Cookie'], undefined)
    const started = await start()
    assert.equal(started.status, 200)
    assert.match(started.headers['Set-Cookie'], /HttpOnly; SameSite=Lax; Max-Age=604800/)
    const guestCookie = started.headers['Set-Cookie'].split(';')[0]
    const authGuest = await newGuest(db)
    const otherCookie = authGuest.cookie.split(';')[0]
    const extended = await start(otherCookie)
    assert.equal(extended.headers['Set-Cookie'].split(';')[0], otherCookie)
    assert.match(extended.headers['Set-Cookie'], /Max-Age=604800/)
    assert.equal((await start(guestCookie)).headers['Set-Cookie'], undefined)
    assert.equal(await currentCustomer(db, { headers: { cookie: guestCookie } }), null)
    assert.equal((await call(handler, '/api/orders', { cookie: guestCookie, method: 'GET' })).status, 401)

    const accepted = await quote()
    const key = randomUUID()
    assert.equal((await create(guestCookie, accepted, key)).data.code, 'RECEIPT_EMAIL_REQUIRED')
    const guestInput = { ...accepted, customer: { ...delivery, email: ' First@Example.com ' } }
    const placed = await create(guestCookie, guestInput, key)
    assert.equal(placed.status, 200)
    const { receipt, orderId } = placed.data
    assert.equal((await create(guestCookie, guestInput, key)).data.orderId, orderId)
    const changed = { ...guestInput, customer: { ...guestInput.customer, email: 'second@example.com' } }
    assert.equal((await create(guestCookie, changed, key)).data.code, 'IDEMPOTENCY_CONFLICT')
    assert.equal((await getOrder(guestCookie, receipt)).data.status, 'pending')
    assert.equal((await getOrder(otherCookie, receipt)).status, 404)
    assert.equal((await getOrder(first, receipt)).status, 404)
    assert.equal((await getOrder(undefined, receipt)).status, 401)

    const payment = { id: 'pay_Guest', order_id: orderId, amount: accepted.totalPaise, currency: 'INR', status: 'captured' }
    providerPayments.set(payment.id, payment)
    const verify = cookie => call(handler, '/api/payments/verify', {
      cookie,
      data: { receipt, paymentId: payment.id, signature: sign(checkoutSecret, orderId + '|' + payment.id) },
    })
    assert.equal((await verify(otherCookie)).status, 404)
    assert.equal((await verify(guestCookie)).data.paid, true)
    assert.deepEqual(await inventory(), { on_hand: reserved, reserved })
    assert.equal((await getOrder(guestCookie, receipt)).data.items[0].name, 'Lumevia')
    const { rows: [guestOrder] } = await db.query(`
      SELECT o.checkout_session_id, o.customer_id, e.recipient_email
      FROM orders o JOIN email_outbox e ON e.order_id = o.id WHERE o.public_id = $1
    `, [receipt])
    assert.equal(guestOrder.customer_id, null)
    assert.equal(guestOrder.recipient_email, 'first@example.com')
    const messages = []
    await runOrderEmailWorker(db, async message => {
      if (message.text.includes(receipt)) messages.push(message)
      return { accepted: [message.to], messageId: message.messageId }
    })
    assert.equal(messages.length, 1)
    assert.equal(messages[0].to, 'first@example.com')

    const { rows: [customer] } = await db.query("SELECT * FROM customers WHERE email = 'first@example.com'")
    const rotated = await signIn(db, customer, guestOrder.checkout_session_id)
    const rotatedCookie = rotated.cookie.split(';')[0]
    assert.equal((await getOrder(guestCookie, receipt)).status, 401)
    assert.equal((await getOrder(rotatedCookie, receipt)).data.paid, true)
    assert.equal((await create(rotatedCookie, guestInput, key)).data.receipt, receipt)
    const history = await call(handler, '/api/orders', { cookie: rotatedCookie, method: 'GET' })
    assert.ok(history.data.items.every(order => order.reference !== receipt))
    await db.query(`
      UPDATE sessions SET created_at = now() - interval '2 seconds', expires_at = now() - interval '1 second'
      WHERE id = $1
    `, [guestOrder.checkout_session_id])
    assert.equal((await getOrder(rotatedCookie, receipt)).status, 401)
  })
  await t.test('summary quantity is repriced, persisted and sent to Razorpay', async () => {
    await db.query('UPDATE inventory SET on_hand = reserved + 2 WHERE sku_id = $1', [sku.id])
    const owner = await shopper('summary@example.com')
    const two = [{ skuId: sku.public_id, qty: 2 }]
    const { quoteKey, totalPaise, lines } = await buildQuote(db, two)
    assert.equal(lines[0].requestIndex, 0)
    const input = { items: two, quoteKey, totalPaise, customer: delivery }
    assert.equal((await create(owner, { ...input, totalPaise: 1 })).status, 409)
    const { receipt, orderId } = (await create(owner, input)).data
    const { rows: [saved] } = await db.query(`
      SELECT l.quantity, o.total_paise FROM orders o JOIN order_lines l ON l.order_id = o.id
      WHERE o.public_id = $1`, [receipt])
    assert.equal(saved.quantity, 2)
    assert.equal(Number(saved.total_paise), totalPaise)
    assert.equal(providerOrders.get(orderId).amount, totalPaise)
    await call(handler, '/api/orders/' + receipt + '/cancel', { cookie: owner, data: {} })
  })

  await t.test('only the owner can cancel and a late capture goes to review', async () => {
    await db.query('UPDATE inventory SET on_hand = reserved + 1 WHERE sku_id = $1', [sku.id])
    const owner = await shopper('edit@example.com')
    const before = await inventory()
    const created = await create(owner, await quote())
    const { receipt, orderId, amount } = created.data
    const cancel = cookie => call(handler, '/api/orders/' + receipt + '/cancel', { cookie, data: {} })
    assert.equal((await cancel(second)).status, 404)
    assert.equal((await inventory()).reserved, before.reserved + 1)
    providerOrders.get(orderId).amount_paid = amount
    assert.equal((await cancel(owner)).data.status, 'pending')
    providerOrders.get(orderId).amount_paid = 0
    assert.equal((await cancel(owner)).data.status, 'cancelled')
    assert.equal((await cancel(owner)).data.status, 'cancelled')
    assert.deepEqual(await inventory(), before)
    const payment = { id: 'pay_LateCancel', order_id: orderId, amount, currency: 'INR', status: 'captured' }
    providerPayments.set(payment.id, payment)
    const { settlePayment, orderDetails } = await import('../src/payments/settle.js')
    await settlePayment(db, await orderDetails(db, 'providerId', orderId), payment)
    assert.equal((await getOrder(owner, receipt)).data.status, 'payment_review')
    assert.deepEqual(await inventory(), before)
  })
})

test('Razorpay requires an explicit matching Live Mode configuration and sends the saved amount and receipt', async () => {
  const live = { mode: 'live', key: 'rzp_live_fixture', secret, webhookSecret: 'separate', origin: 'https://eshloria.example' }
  assert.throws(() => razorpayGateway({ mode: 'test', key: live.key, secret }), /credentials must match/)
  assert.throws(() => razorpayGateway({ ...live, key: 'rzp_test_fixture' }), /credentials must match/)
  assert.throws(() => razorpayGateway({ ...live, webhookSecret: secret }), /separate/)
  assert.throws(() => razorpayGateway({ ...live, origin: 'https://eshloria.example/' }), /exact HTTPS/)
  const gateway = razorpayGateway({
    ...live,
    fetcher: async (url, options) => {
      assert.equal(url, 'https://api.razorpay.com/v1/orders')
      assert.equal(options.method, 'POST')
      assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from(live.key + ':' + secret).toString('base64'))
      assert.deepEqual(JSON.parse(options.body), { receipt: 'receipt-uuid', amount: 4000, currency: 'INR' })
      return { ok: true, json: async () => ({ id: 'order_Fixture' }) }
    },
  })
  assert.equal((await gateway.createOrder({ merchant_ref: 'receipt-uuid', total_paise: '4000', currency: 'INR' })).id, 'order_Fixture')
})

import { locations, streetAddress, verifyCaptcha } from '../src/orders/delivery.js'

test('delivery requires the complete PIN location and street details', () => {
  for (const key of ['state', 'district', 'postOffice', 'city', 'house', 'locality', 'pincode']) {
    assert.throws(() => streetAddress({ ...delivery, [key]: '' }))
  }
  assert.throws(() => streetAddress({ ...delivery, postOffice: 'Mumbai' }))
})

test('checkout checks Turnstile response, hostname and action', async t => {
  const env = { ...process.env }
  process.env.TURNSTILE_SECRET_KEY = 'mock-secret'
  process.env.TURNSTILE_SITE_KEY = 'mock-site'
  t.after(() => {
    for (const key of ['TURNSTILE_SECRET_KEY', 'TURNSTILE_SITE_KEY']) {
      if (env[key] === undefined) delete process.env[key]
      else process.env[key] = env[key]
    }
  })
  const result = { success: true, hostname: 'example.org', action: 'checkout' }
  t.mock.method(globalThis, 'fetch', async () => Response.json(result))
  const check = token => verifyCaptcha(token, 'live', 'https://example.org')
  await assert.rejects(check(''))
  await check('token')
  result.hostname = 'other.org'
  await assert.rejects(check('token'))
  result.hostname = 'example.org'
  result.action = 'login'
  await assert.rejects(check('token'))
  result.action = 'checkout'
  result.success = false
  await assert.rejects(check('token'))
})

test('PIN directory resolves corrected states and rejects unknown codes', () => {
  for (const [pin, state] of [['500001', 'Telangana'], ['194101', 'Ladakh'], ['440001', 'Maharashtra']]) {
    assert.deepEqual([...new Set(locations(pin).map(row => row.state))], [state])
  }
  assert.deepEqual(locations('999999'), [])
})
