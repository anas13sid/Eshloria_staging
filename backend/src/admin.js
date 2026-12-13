import { randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import { legacyOrders, read, save } from './commerce.js'
import { catalogRows, editSku, publicProduct } from './catalog.js'
import { RequestError } from './http.js'

const sessions = new Map()
const failures = new Map()
const lifetime = 4 * 60 * 60 * 1000
const digest = text => createHash('sha256').update(text).digest()
const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
function cookie(value, seconds) {
  return 'staff_session=' + value + '; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=' + seconds + secure
}

export async function admin(db, req, res, action) {
  function send(status, data) {
    res.writeHead(status, {'Content-Type':'application/json', 'Cache-Control':'no-store'})
    res.end(JSON.stringify(data))
  }
  const token = /(?:^|; )staff_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1]
  const now = Date.now()
  for (const [key, session] of sessions) if (session.expiresAt <= now) sessions.delete(key)
  try {
    if (req.method === 'GET' && action === 'panel') {
      if (!sessions.has(token)) return send(401,{error:'Sign in to continue.'})
      const { rows } = await db.query(`
        SELECT o.public_id AS reference, o.status, o.total_paise,
          (SELECT p.payment_mode FROM payment_orders p WHERE p.order_id = o.id ORDER BY p.id DESC LIMIT 1) AS payment_mode,
          EXISTS (
            SELECT 1 FROM payment_orders p JOIN payments pay ON pay.payment_order_id = p.id
            WHERE p.order_id = o.id AND pay.review_reason IS NOT NULL
          ) AS needs_review
        FROM orders o ORDER BY o.created_at DESC, o.id DESC LIMIT 200
      `)
      return send(200, {
        products: (await catalogRows(db, { staff: true })).map(row => publicProduct(row, true)),
        orders: [...rows.map(row => ({
          reference: row.reference, status: row.status, paid: row.status === 'paid',
          total: Number(row.total_paise) / 100, needsReview: row.needs_review, paymentMode: row.payment_mode,
        })), ...legacyOrders()],
        promotions: read('promotion-drafts') || [],
      })
    }
    if (req.method !== 'POST') return send(405,{error:'Method unavailable.'})
    // This header forces cross-origin scripts to preflight. The server grants no CORS access.
    if (req.headers['x-staff-request'] !== '1' || req.headers['sec-fetch-site'] === 'cross-site') return send(403,{error:'Request denied.'})
    if (action !== 'login' && !sessions.has(token)) return send(401,{error:'Sign in to continue.'})
    let raw = ''
    for await (const chunk of req) {
      raw += chunk
      if (Buffer.byteLength(raw)>8192) return send(413,{error:'Request too large.'})
    }
    let input
    try { input = JSON.parse(raw) } catch { return send(400,{error:'Invalid request.'}) }
    if (!input || typeof input !== 'object') return send(400,{error:'Invalid request.'})
    if (action === 'login') {
      const email = process.env.ADMIN_EMAIL?.trim().toLowerCase()
      const password = process.env.ADMIN_PASSWORD
      if (!email || !password) return send(503,{error:'Configure ADMIN_EMAIL and ADMIN_PASSWORD on the backend.'})
      const ip = req.socket.remoteAddress
      const tries = failures.get(ip)
      if (tries?.until > now && tries.count >= 8) return send(429,{error:'Too many attempts. Try again in 10 minutes.'})
      if (typeof input.password !== 'string' || !timingSafeEqual(digest(input.password),digest(password)) || String(input.email).trim().toLowerCase() !== email) {
        failures.set(ip,{until:tries?.until > now ? tries.until : now + 600000,count:tries?.until > now ? tries.count + 1 : 1})
        return send(401,{error:'Email or password is incorrect.'})
      }
      failures.delete(ip)
      sessions.delete(token)
      const next = randomBytes(32).toString('hex')
      sessions.set(next, { email, expiresAt: now + lifetime })
      res.setHeader('Set-Cookie',cookie(next,lifetime/1000))
    } else if (action === 'logout') {
      sessions.delete(token)
      res.setHeader('Set-Cookie',cookie('',0))
    } else if (action === 'price' || action === 'inventory') {
      await editSku(db, sessions.get(token).email, action, input)
    } else if (action === 'promotions') {
      const name = String(input.name || '').trim()
      if (!name || name.length>80 || !['Offer','Coupon'].includes(input.kind) || !Number.isInteger(input.percent) || input.percent<1 || input.percent>100) return send(400,{error:'Enter a name and a discount between 1 and 100 percent.'})
      const drafts = read('promotion-drafts') || []
      save('promotion-drafts',[...drafts,{name,kind:input.kind,percent:input.percent}])
    } else return send(404,{error:'Unknown action.'})
    send(200,{ok:true})
  } catch (error) {
    if (error instanceof RequestError) return send(error.status, { error: error.message })
    console.error('Staff request failed', error.code || error.name)
    send(500, { error: 'Could not complete the staff request.' })
  }
}
