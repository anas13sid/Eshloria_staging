import { createHash, randomBytes } from 'node:crypto'

const cookieName = process.env.NODE_ENV === 'production' ? '__Host-eshloria_session' : 'eshloria_session'
const sessionSeconds = 7 * 24 * 60 * 60
export const guestSeconds = 60 * 60

function readToken(req) {
  const cookie = req.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(cookieName + '='))
  const token = cookie?.slice(cookieName.length + 1)
  return /^[a-f0-9]{64}$/.test(token ?? '') ? token : null
}

export function tokenDigest(req) {
  const token = readToken(req)
  return token ? digest(token) : null
}

function digest(token) {
  return createHash('sha256').update(token).digest()
}

function sessionCookie(token, maxAge) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`
}

export const clearSessionCookie = () => sessionCookie('', 0)

export async function checkoutSession(db, req, { lock = false } = {}) {
  const token = tokenDigest(req)
  if (!token) return null
  const { rows: [session] } = await db.query(`
    SELECT c.id AS customer_id, s.id AS session_id, c.public_id AS id, c.full_name AS name, c.email,
      s.expires_at < now() + interval '1 day' AS renew_checkout
    FROM sessions s
    LEFT JOIN customers c ON c.id = s.customer_id
    WHERE s.token_digest = $1 AND s.revoked_at IS NULL AND s.expires_at > now()
      AND (s.customer_id IS NULL OR (c.disabled_at IS NULL AND c.email_verified_at IS NOT NULL))
    ${lock ? 'FOR UPDATE OF s' : ''}
  `, [token])
  return session ?? null
}

export async function currentCustomer(db, req) {
  const session = await checkoutSession(db, req)
  return session?.customer_id ? { id: session.id, name: session.name, email: session.email } : null
}

export async function findGuest(db, token) {
  if (!token) return null
  const { rows: [session] } = await db.query(`
    SELECT id FROM sessions
    WHERE token_digest = $1 AND customer_id IS NULL AND revoked_at IS NULL AND expires_at > now()
    FOR UPDATE
  `, [token])
  return session?.id ?? null
}

export async function newGuest(db, seconds = guestSeconds) {
  const token = randomBytes(32).toString('hex')
  const { rows: [session] } = await db.query(`
    INSERT INTO sessions (token_digest, expires_at) VALUES ($1, now() + $2 * interval '1 second')
    RETURNING id
  `, [digest(token), seconds])
  return { id: session.id, cookie: sessionCookie(token, seconds) }
}

export async function extendGuestCheckout(db, req, sessionId) {
  await db.query(`
    UPDATE sessions SET expires_at = now() + $2 * interval '1 second', last_seen_at = now()
    WHERE id = $1
  `, [sessionId, sessionSeconds])
  return sessionCookie(readToken(req), sessionSeconds)
}

export const newGuestCheckout = db => newGuest(db, sessionSeconds)

export async function signIn(db, customer, guestId) {
  const token = randomBytes(32).toString('hex')
  const values = [customer.id, digest(token), sessionSeconds]
  if (guestId) {
    await db.query(`
      UPDATE sessions SET customer_id = $1, token_digest = $2, authenticated_at = now(),
        last_seen_at = now(), expires_at = now() + $3 * interval '1 second'
      WHERE id = $4
    `, [...values, guestId])
  } else {
    await db.query(`
      INSERT INTO sessions (customer_id, token_digest, authenticated_at, expires_at)
      VALUES ($1, $2, now(), now() + $3 * interval '1 second')
    `, values)
  }
  return {
    body: { customer: { id: customer.public_id, name: customer.full_name, email: customer.email } },
    cookie: sessionCookie(token, sessionSeconds),
  }
}
