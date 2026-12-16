export class RequestError extends Error {
  constructor(status, message, details = {}) {
    super(message)
    this.status = status
    this.details = details
  }
}

export function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(data))
}

export function sendError(res, error) {
  if (error instanceof RequestError) return sendJson(res, error.status, { error: error.message, ...error.details })
  console.error('Commerce request failed', error.code || error.name)
  sendJson(res, 503, { error: 'Commerce is temporarily unavailable. Please try again.' })
}

export async function rawBody(req, limit) {
  const chunks = []
  let length = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    length += bytes.length
    if (length > limit) {
      req.resume()
      throw new RequestError(413, 'Request body is too large.')
    }
    chunks.push(bytes)
  }
  return Buffer.concat(chunks)
}

export async function jsonBody(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new RequestError(415, 'Submit a JSON request.')
  }
  const body = await rawBody(req, 16 * 1024)
  try {
    const value = JSON.parse(body.toString('utf8'))
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch {
    // Invalid JSON is handled below.
  }
  throw new RequestError(400, 'Invalid request.')
}

export const isUuid = value => typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)

export function readEmail(value) {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  return email.length <= 254 && /^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email) ? email : null
}
