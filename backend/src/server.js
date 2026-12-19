import { createServer } from 'node:http'
import { admin } from './admin.js'
import { createCodeMailer } from './auth/mail.js'
import { createAuthHandler } from './auth/routes.js'
import { serveCatalog } from './catalog.js'
import { pool } from './db/pool.js'
import { createSmtpSender } from './email/smtp.js'
import { startOrderEmailWorker } from './email/worker.js'
import { createOrderHandler } from './orders/routes.js'
import { razorpayGateway } from './payments/gateway.js'
import { startPaymentWorker } from './payments/worker.js'
import { serveQuote } from './quote.js'

const smtp = createSmtpSender()
const auth = createAuthHandler(pool, { mailer: createCodeMailer(smtp) })
const gateway = razorpayGateway()
if (gateway) {
  try {
    await pool.query('SELECT payment_mode FROM payment_orders LIMIT 0')
    await pool.query('SELECT payment_mode FROM payment_events LIMIT 0')
    await pool.query('SELECT order_id FROM email_outbox LIMIT 0')
    await pool.query('SELECT scope FROM auth_rate_limits LIMIT 0')
    const { rowCount } = await pool.query(`
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'payments'::regclass AND conname = 'payments_status_with_refunded_check'
    `)
    if (!rowCount) throw new Error('Missing payment refund status constraint')
  } catch (error) {
    console.error('Payment database check failed. Verify the database connection and migrations 003–007.', error.code || error.name)
    await pool.end()
    process.exit(1)
  }
}
const orders = createOrderHandler(pool, { gateway })

createServer((request, response) => {
  const path = request.url.split('?')[0]
  if (path.startsWith('/api/auth/')) return auth(request, response, path.slice(10))
  if (path.startsWith('/api/admin/')) return admin(pool, request, response, path.slice(11))
  if (path.startsWith('/api/checkout/') || [ '/api/payments/create', '/api/payments/verify', '/api/payments/webhook', '/api/orders'].includes(path) || path.startsWith('/api/orders/')) {
    return orders(request, response, path)
  }
  if (path === '/api/quote') return serveQuote(pool, request, response)
  if (/^\/api\/products(?:\/[^/]+)?\/?$/.test(path)) return serveCatalog(pool, request, response, path)
  response.writeHead(404)
  response.end()
}).listen(Number(process.env.PORT || 3001), process.env.BACKEND_BIND_HOST || (gateway?.mode === 'live' ? '127.0.0.1' : undefined))

startPaymentWorker(pool, gateway)
startOrderEmailWorker(pool, smtp)
