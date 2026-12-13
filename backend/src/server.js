import { createServer } from 'node:http'
import { admin } from './admin.js'
import { createCodeMailer } from './auth/mail.js'
import { createAuthHandler } from './auth/routes.js'
import { serveCatalog } from './catalog.js'
import { pool } from './db/pool.js'
import { createSmtpSender } from './email/smtp.js'
import { startOrderEmailWorker } from './email/worker.js'
import { createOrderHandler } from './orders/routes.js'
import { testGateway } from './payments/gateway.js'
import { startPaymentWorker } from './payments/worker.js'
import { serveQuote } from './quote.js'

const smtp = createSmtpSender()
const auth = createAuthHandler(pool, { mailer: createCodeMailer(smtp) })
const gateway = testGateway()
const orders = createOrderHandler(pool, { gateway })

createServer((request, response) => {
  const path = request.url.split('?')[0]
  if (path.startsWith('/api/auth/')) return auth(request, response, path.slice(10))
  if (path.startsWith('/api/admin/')) return admin(pool, request, response, path.slice(11))
  if (['/api/payments/create', '/api/payments/verify', '/api/payments/webhook'].includes(path) || path.startsWith('/api/orders/')) {
    return orders(request, response, path)
  }
  if (path === '/api/quote') return serveQuote(pool, request, response)
  if (/^\/api\/products(?:\/[^/]+)?\/?$/.test(path)) return serveCatalog(pool, request, response, path)
  response.writeHead(404)
  response.end()
}).listen(Number(process.env.PORT || 3001))

startPaymentWorker(pool, gateway)
startOrderEmailWorker(pool, smtp)
