import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { test } from 'node:test'
import { createAuthHandler } from '../src/auth/routes.js'
import { createOrderHandler } from '../src/orders/routes.js'
import { database } from './support/database.js'

const origin = 'http://localhost:5173'
const password = 'a good test password'
const signupEmail = 'shopper@example.com'

function makeBrowser(handler) {
  let cookie
  return {
    get cookie() { return cookie },
    async call(path, input, { requestOrigin = origin, session = cookie } = {}) {
      const req = Readable.from(input === undefined ? [] : [Buffer.from(JSON.stringify(input))])
      req.method = input === undefined ? 'GET' : 'POST'
      req.headers = { 'content-type': 'application/json', origin: requestOrigin, cookie: session }
      req.socket = { remoteAddress: '127.0.0.1' }
      const response = {}
      const res = {
        writeHead(status, headers) {
          Object.assign(response, { status, headers })
          if (headers['Set-Cookie']) cookie = headers['Set-Cookie'].split(';')[0]
        },
        end(body) { response.body = JSON.parse(body) },
      }
      await handler(req, res, path)
      return response
    },
  }
}

test('customer authentication and checkout against PostgreSQL', async t => {
  const db = await database(t)
  for (const file of ['003_create_commerce_schema', '004_create_customer_auth', '004_create_customer_auth']) {
    await db.query(await readFile(new URL(`../migrations/${file}.sql`, import.meta.url), 'utf8'))
  }
  const mailbox = []
  const handler = createAuthHandler(db, {
    mailer: async mail => { mailbox.push(mail) },
    otpSecret: randomBytes(32).toString('hex'),
    origin,
  })
  const browser = makeBrowser(handler)
  const other = makeBrowser(handler)
  const requestCode = (client, email, purpose) => client.call('otp/request', { email, purpose })
  const allowResend = () => db.query(`UPDATE auth_rate_limits SET resets_at = clock_timestamp() WHERE scope = 'otp-send-email'`)
  const signup = { email: signupEmail, purpose: 'signup', name: 'Test Shopper', password }

  await t.test('blocks cross-origin writes and guest payment creation', async () => {
    assert.equal((await browser.call('session')).body.customer, null)
    assert.equal((await browser.call('otp/request', signup, { requestOrigin: 'https://elsewhere.test' })).status, 403)
    const guestPayment = makeBrowser(createOrderHandler(db, { origin }))
    const result = await guestPayment.call('/api/payments/create', { customer: { address: 'Test address' } })
    assert.equal(result.status, 401)
    assert.equal(result.body.code, 'SESSION_REQUIRED')
  })

  await t.test('shares the 60-second cooldown and rotates the signup session', async () => {
    const responses = await Promise.all([
      requestCode(browser, ' Shopper@example.com ', 'signup'),
      requestCode(other, signupEmail, 'signup'),
    ])
    assert.deepEqual(responses.map(result => result.status).sort(), [202, 429])
    const winner = responses[0].status === 202 ? browser : other
    const stranger = winner === browser ? other : browser
    const response = responses.find(result => result.status === 202)
    assert.equal(response.body.retryAfter, 60)
    assert.equal(mailbox.length, 1)
    const early = await requestCode(stranger, signupEmail, 'login')
    assert.equal(early.status, 429)
    assert.ok(early.headers['Retry-After'] > 0 && early.headers['Retry-After'] <= 60)
    const details = { ...signup, challengeId: response.body.challengeId, code: mailbox.at(-1).code }
    assert.equal((await stranger.call('otp/complete', details)).status, 400)
    const guestCookie = winner.cookie
    const created = await winner.call('otp/complete', details)
    assert.equal(created.body.customer.email, signupEmail)
    assert.match(created.body.customer.id, /^[a-f0-9-]{36}$/)
    assert.notEqual(winner.cookie, guestCookie)
    assert.equal((await winner.call('session', undefined, { session: guestCookie })).body.customer, null)
    assert.equal((await winner.call('otp/complete', details)).status, 400)
    assert.equal((await winner.call('logout', {})).body.customer, null)
    assert.equal((await winner.call('session')).body.customer, null)
  })

  await t.test('supports password and OTP sign-in, replacing old codes on resend', async () => {
    assert.equal((await browser.call('password/login', { email: signupEmail, password: 'wrong' })).status, 401)
    assert.equal((await browser.call('password/login', { email: signupEmail, password })).body.customer.email, signupEmail)
    await allowResend()
    const first = await requestCode(other, signupEmail, 'login')
    const previousCode = mailbox.at(-1).code
    await allowResend()
    const second = await requestCode(other, signupEmail, 'login')
    const newCode = mailbox.at(-1).code
    const details = { email: signupEmail, purpose: 'login' }
    assert.equal((await other.call('otp/complete', { ...details, challengeId: first.body.challengeId, code: previousCode })).status, 400)
    assert.equal((await other.call('otp/complete', { ...details, challengeId: second.body.challengeId, code: newCode })).body.customer.email, signupEmail)
  })

  await t.test('expires codes and blocks the sixth guess', async () => {
    const guest = makeBrowser(handler)
    await allowResend()
    const response = await requestCode(guest, signupEmail, 'login')
    const details = { email: signupEmail, purpose: 'login', challengeId: response.body.challengeId }
    const correct = mailbox.at(-1).code
    const wrong = correct === '000000' ? '000001' : '000000'
    for (let attempt = 0; attempt < 5; attempt++) {
      assert.equal((await guest.call('otp/complete', { ...details, code: wrong })).status, 400)
    }
    assert.equal((await guest.call('otp/complete', { ...details, code: correct })).status, 400)

    await allowResend()
    const next = await requestCode(guest, signupEmail, 'login')
    await db.query(`UPDATE auth_challenges SET expires_at = clock_timestamp() WHERE public_id = $1`, [next.body.challengeId])
    assert.equal((await guest.call('otp/complete', { ...details, challengeId: next.body.challengeId, code: mailbox.at(-1).code })).status, 400)
  })

  await t.test('resets password and revokes both existing sign-ins', async () => {
    const recovery = makeBrowser(handler)
    await allowResend()
    const response = await requestCode(recovery, signupEmail, 'reset')
    const newPassword = 'a totally new test password'
    const reset = await recovery.call('otp/complete', {
      email: signupEmail, purpose: 'reset', challengeId: response.body.challengeId, code: mailbox.at(-1).code, password: newPassword,
    })
    assert.equal(reset.body.reset, true)
    assert.equal((await browser.call('session')).body.customer, null)
    assert.equal((await other.call('session')).body.customer, null)
    assert.equal((await recovery.call('password/login', { email: signupEmail, password })).status, 401)
    assert.equal((await recovery.call('password/login', { email: signupEmail, password: newPassword })).body.customer.email, signupEmail)
  })

  await t.test('returns the same code-request shape for unknown accounts', async () => {
    const count = mailbox.length
    const response = await requestCode(makeBrowser(handler), 'unknown@example.test', 'login')
    assert.equal(response.status, 202)
    assert.equal(response.body.retryAfter, 60)
    assert.ok(response.body.challengeId)
    assert.equal(mailbox.length, count)
  })

  await t.test('rate-limits password attempts even for an unknown email', async () => {
    const input = { email: 'rate-limit@example.test', password: 'invalid password' }
    for (let attempt = 0; attempt < 10; attempt++) {
      assert.equal((await browser.call('password/login', input)).status, 401)
    }
    const result = await browser.call('password/login', input)
    assert.equal(result.status, 429)
    assert.ok(result.headers['Retry-After'] > 0)
  })

  await t.test('blocks sending codes to additional addresses after the source limit', async () => {
    await db.query("DELETE FROM auth_rate_limits WHERE scope = 'otp-send-source'")
    for (let attempt = 0; attempt < 20; attempt++) {
      assert.equal((await requestCode(browser, `rate-limit-${attempt}@example.test`, 'login')).status, 202)
    }
    const result = await requestCode(browser, 'another@example.test', 'login')
    assert.equal(result.status, 429)
    assert.ok(result.headers['Retry-After'] > 0)
  })
})
