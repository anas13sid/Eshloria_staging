import { createRequire } from 'node:module'
import { RequestError } from '../http.js'

// The 2.5.9 ESM build uses __dirname, so use its CommonJS entry point.
const { getIndiaPincode } = createRequire(import.meta.url)('india-pincode')
const title = text => text.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())

export function locations(pin) {
  if (typeof pin !== 'string' || !/^[1-9]\d{5}$/.test(pin)) return []
  const choices = new Map()
  const result = getIndiaPincode().getByPincode(pin, { limit: Number.MAX_SAFE_INTEGER })
  for (const row of result.data?.data ?? []) {
    const location = { state: title(row.state), district: title(row.district), postOffice: row.area }
    choices.set(JSON.stringify(location), location)
  }
  return [...choices.values()]
}

export function streetAddress(customer = {}) {
  const { house, locality, state, district, city, postOffice, pincode } = customer ?? {}
  if (![house, locality].every(s => typeof s === 'string' && s.length <= 150 &&
    !/[\r\n]/.test(s) && /[\p{L}\p{N}]/u.test(s)) || !/\d/.test(house) || locality.trim().length < 3) {
    throw new RequestError(400, 'Enter your house or flat number and locality.')
  }
  if (typeof city !== 'string' || city.length > 100 || !/\p{L}/u.test(city) || /[\r\n]/.test(city)) {
    throw new RequestError(400, 'Enter your city or village.')
  }
  if (!locations(pincode).some(x => x.state === state && x.district === district && x.postOffice === postOffice)) {
    throw new RequestError(400, 'Choose a state, district and post office matching your PIN code.')
  }
  return [house.trim(), locality.trim(), city.trim(), postOffice + " PO", district + ' district', state].join(', ')
}

export function captchaConfig(mode) {
  const siteKey = process.env.TURNSTILE_SITE_KEY
  const secret = process.env.TURNSTILE_SECRET_KEY
  if (siteKey && secret && !/^[123]x0000/.test(siteKey) && !/^[123]x0000/.test(secret)) return { siteKey, secret }
  if (!siteKey && !secret && mode === 'test' && process.env.NODE_ENV !== 'production' &&
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(process.env.AUTH_ORIGIN || 'http://localhost:5173')) {
    return { siteKey: '1x00000000000000000000AA', secret: '1x0000000000000000000000000000000AA', demo: true }
  }
  throw new RequestError(503, 'Checkout verification is unavailable. Please try again later.')
}

export async function verifyCaptcha(token, mode, origin) {
  const { secret, demo } = captchaConfig(mode)
  if (typeof token !== 'string' || !token.trim() || token.length > 2048) {
    throw new RequestError(400, 'Complete the security check.')
  }
  let result
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body: new URLSearchParams({ secret, response: token }), signal: AbortSignal.timeout(6000),
    })
    if (!res.ok) throw new Error()
    result = await res.json()
  } catch {
    throw new RequestError(503, 'Security check unavailable. Please retry.')
  }
  if (!result?.success || (!demo && (result.action !== 'checkout' || result.hostname !== new URL(origin).hostname))) {
    throw new RequestError(400, 'Security check failed or expired. Please retry.')
  }
}
