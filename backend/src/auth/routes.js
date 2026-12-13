import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import argon2 from 'argon2'
import { transaction } from '../db/pool.js'
import { charge, requestSource } from './rate-limits.js'
import { clearSessionCookie, currentCustomer, findGuest, newGuest, signIn, tokenDigest } from './sessions.js'

const purposes = new Set(['signup', 'login', 'reset'])
const resendSeconds = 60
const rateWindow = 15 * 60
const passwordOptions = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 }
const invalidLogin = { status: 401, body: { error: 'Email or password is incorrect.' } }
const invalidCode = { status: 400, body: { error: 'That code is incorrect or expired. Check the code or request a new one.' } }
const unavailable = { status: 503, body: { error: 'Account services are temporarily unavailable. Try again shortly.' } }
let dummyPasswordHash

function readEmail(value) {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  return email.length <= 254 && /^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email) ? email : null
}

function validPassword(password, isNew = false) {
  if (typeof password !== 'string' || password.length > 256 || password.includes('\u0000')) return false
  const length = [...password].length
  return length <= 128 && length >= (isNew ? 15 : 1)
}

function signCode(secret, challengeId, code) {
  return createHmac('sha256', secret).update(challengeId + ':' + code).digest()
}

function throttled(retryAfter) {
  return { status: 429, retryAfter, body: { retryAfter, error: 'Too many attempts. Please wait and try again.' } }
}

function invalid(error) {
  return { status: 400, body: { error } }
}

function send(res, result) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  if (result.cookie) headers['Set-Cookie'] = result.cookie
  if (result.retryAfter) headers['Retry-After'] = result.retryAfter
  res.writeHead(result.status ?? 200, headers)
  res.end(JSON.stringify(result.body))
}

async function readInput(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return null
  const chunks = []
  let size = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > 8192) {
      req.resume()
      return null
    }
    chunks.push(chunk)
  }
  try {
    const input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return input && typeof input === 'object' && !Array.isArray(input) ? input : null
  } catch {
    return null
  }
}

async function passwordLogin(db, req, source, input) {
  const email = readEmail(input.email)
  if (!email || !validPassword(input.password)) return invalidLogin
  const retryAfter = await transaction(db, async client => {
    const sourceWait = await charge(client, 'password-source', source, 60, rateWindow)
    return sourceWait || charge(client, 'password-email', email, 10, rateWindow)
  })
  if (retryAfter) return throttled(retryAfter)

  const { rows: [customer] } = await db.query(`
    SELECT password_hash FROM customers
    WHERE email = $1 AND email_verified_at IS NOT NULL AND disabled_at IS NULL
  `, [email])
  const passwordHash = customer?.password_hash
  if (!passwordHash) {
    dummyPasswordHash ??= argon2.hash(randomBytes(32), passwordOptions)
    await argon2.verify(await dummyPasswordHash, input.password)
    return invalidLogin
  }
  if (!await argon2.verify(passwordHash, input.password)) return invalidLogin

  return transaction(db, async client => {
    const guestId = await findGuest(client, tokenDigest(req))
    const { rows: [current] } = await client.query(`
      SELECT id, public_id, full_name, email FROM customers
      WHERE email = $1 AND password_hash = $2 AND email_verified_at IS NOT NULL AND disabled_at IS NULL
      FOR UPDATE
    `, [email, passwordHash])
    return current ? signIn(client, current, guestId) : invalidLogin
  })
}

async function requestCode(db, req, source, email, purpose, secret) {
  return transaction(db, async client => {
    const sourceWait = await charge(client, 'otp-send-source', source, 20, rateWindow)
    if (sourceWait) return throttled(sourceWait)
    const emailWait = await charge(client, 'otp-send-email', email, 1, resendSeconds)
    if (emailWait) return throttled(emailWait)

    const sessionId = await findGuest(client, tokenDigest(req))
    const guest = sessionId ? { id: sessionId } : await newGuest(client)
    const { rows: [customer] } = await client.query(`
      SELECT email_verified_at IS NOT NULL AND disabled_at IS NULL AS can_sign_in
      FROM customers WHERE email = $1
    `, [email])
    const deliver = purpose === 'signup' ? !customer : customer?.can_sign_in
    const challengeId = randomUUID()
    const code = randomInt(0, 1000000).toString().padStart(6, '0')
    const digest = deliver ? signCode(secret, challengeId, code) : randomBytes(32)

    await client.query(`
      UPDATE auth_challenges SET consumed_at = now()
      WHERE session_id = $1 AND email = $2 AND purpose = $3 AND consumed_at IS NULL
    `, [guest.id, email, purpose])
    await client.query(`
      INSERT INTO auth_challenges (public_id, session_id, email, purpose, code_digest, expires_at)
      VALUES ($1, $2, $3, $4, $5, now() + interval '10 minutes')
    `, [challengeId, guest.id, email, purpose, digest])
    return {
      status: 202,
      cookie: guest.cookie,
      body: { challengeId, retryAfter: resendSeconds },
      mail: deliver ? { email, purpose, code } : null,
    }
  })
}

async function completeCode(db, req, source, email, purpose, secret, input) {
  const { challengeId, code, password } = input
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(challengeId ?? '') ||
      typeof code !== 'string' || !/^\d{6}$/.test(code)) return invalidCode
  if (purpose !== 'login' && !validPassword(password, true)) {
    return invalid('Use a password between 15 and 128 characters.')
  }
  if (purpose === 'signup' && (!name || name.length > 120 || /[\u0000-\u001f]/.test(name))) {
    return invalid('Enter a name of up to 120 characters.')
  }

  return transaction(db, async client => {
    const sourceWait = await charge(client, 'otp-verify-source', source, 60, rateWindow)
    if (sourceWait) return throttled(sourceWait)
    const guestId = await findGuest(client, tokenDigest(req))
    if (!guestId) return invalidCode
    const { rows: [challenge] } = await client.query(`
      SELECT code_digest FROM auth_challenges
      WHERE public_id = $1 AND session_id = $2 AND email = $3 AND purpose = $4
        AND expires_at > now() AND consumed_at IS NULL AND attempts < 5
      FOR UPDATE
    `, [challengeId, guestId, email, purpose])
    if (!challenge) return invalidCode
    if (!timingSafeEqual(challenge.code_digest, signCode(secret, challengeId, code))) {
      await client.query('UPDATE auth_challenges SET attempts = attempts + 1 WHERE public_id = $1', [challengeId])
      return invalidCode
    }
    await client.query('UPDATE auth_challenges SET consumed_at = now() WHERE public_id = $1', [challengeId])

    if (purpose === 'signup') {
      const hash = await argon2.hash(password, passwordOptions)
      const { rows: [customer] } = await client.query(`
        INSERT INTO customers (email, full_name, password_hash, email_verified_at)
        VALUES ($1, $2, $3, now())
        ON CONFLICT (email) DO NOTHING
        RETURNING id, public_id, full_name, email
      `, [email, name, hash])
      return customer ? signIn(client, customer, guestId) : invalidCode
    }

    const { rows: [customer] } = await client.query(`
      SELECT id, public_id, full_name, email FROM customers
      WHERE email = $1 AND email_verified_at IS NOT NULL AND disabled_at IS NULL
      FOR UPDATE
    `, [email])
    if (!customer) return invalidCode
    if (purpose === 'login') return signIn(client, customer, guestId)

    const hash = await argon2.hash(password, passwordOptions)
    await client.query('UPDATE customers SET password_hash = $1, updated_at = now() WHERE id = $2', [hash, customer.id])
    await client.query('UPDATE sessions SET revoked_at = now() WHERE customer_id = $1 AND revoked_at IS NULL', [customer.id])
    await client.query('UPDATE sessions SET revoked_at = now() WHERE id = $1', [guestId])
    return { body: { reset: true }, cookie: clearSessionCookie() }
  })
}

export function createAuthHandler(db, {
  mailer,
  otpSecret = process.env.AUTH_OTP_SECRET,
  origin = process.env.AUTH_ORIGIN || (process.env.NODE_ENV !== 'production' ? 'http://localhost:5173' : null),
} = {}) {
  return async function auth(req, res, path) {
    try {
      if (path === 'session' && req.method === 'GET') {
        return send(res, { body: { customer: await currentCustomer(db, req) } })
      }
      if (req.method !== 'POST') return send(res, { status: 405, body: { error: 'Method not allowed.' } })
      if (!origin || req.headers.origin !== origin) {
        return send(res, { status: 403, body: { error: 'Request origin is not allowed.' } })
      }
      if (path === 'logout') {
        const token = tokenDigest(req)
        if (token) await db.query('UPDATE sessions SET revoked_at = now() WHERE token_digest = $1 AND revoked_at IS NULL', [token])
        return send(res, { body: { customer: null }, cookie: clearSessionCookie() })
      }
      const input = await readInput(req)
      if (!input) return send(res, invalid('Invalid request.'))
      const source = requestSource(req)
      if (path === 'password/login') return send(res, await passwordLogin(db, req, source, input))
      if (path !== 'otp/request' && path !== 'otp/complete') {
        return send(res, { status: 404, body: { error: 'Account route not found.' } })
      }
      if (!otpSecret || Buffer.byteLength(otpSecret) < 32 || (path === 'otp/request' && !mailer)) {
        return send(res, unavailable)
      }
      const email = readEmail(input.email)
      if (!email || !purposes.has(input.purpose)) return send(res, invalid('Enter a valid email address.'))
      const result = path === 'otp/request'
        ? await requestCode(db, req, source, email, input.purpose, otpSecret)
        : await completeCode(db, req, source, email, input.purpose, otpSecret, input)
      send(res, result)
      if (result.mail) {
        // Send after committing the challenge and returning the same response for every eligible address.
        Promise.resolve().then(() => mailer(result.mail)).catch(error => {
          console.error('Authentication email delivery failed', error.code || error.name)
        })
      }
    } catch (error) {
      console.error('Customer authentication failed', error.code || error.name)
      send(res, unavailable)
    }
  }
}
