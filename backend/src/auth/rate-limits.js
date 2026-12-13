import { createHash } from 'node:crypto'
import { isIP } from 'node:net'

function digest(value) {
  return createHash('sha256').update(value).digest()
}

export function requestSource(req) {
  const peer = req.socket.remoteAddress?.replace(/^::ffff:/, '') || 'unknown'
  const forwarded = req.headers['x-real-ip']
  // Set this only for a proxy that overwrites X-Real-IP with the client address.
  const address = peer === process.env.AUTH_TRUSTED_PROXY_IP && typeof forwarded === 'string' && isIP(forwarded)
    ? forwarded.replace(/^::ffff:/, '')
    : peer
  if (isIP(address) !== 6) return address
  const [left, right] = address.split('::')
  const expanded = left.split(':').filter(Boolean)
  if (right !== undefined) {
    const tail = right.split(':').filter(Boolean)
    expanded.push(...Array(8 - expanded.length - tail.length).fill('0'), ...tail)
  }
  return expanded.slice(0, 4).map(part => parseInt(part, 16).toString(16)).join(':')
}

export async function charge(db, scope, subject, limit, seconds) {
  const key = digest(subject)
  const result = await db.query(`
    INSERT INTO auth_rate_limits AS rate (scope, subject_digest, attempts, resets_at)
    VALUES ($1, $2, 1, clock_timestamp() + $3 * interval '1 second')
    ON CONFLICT (scope, subject_digest) DO UPDATE SET
      attempts = CASE WHEN rate.resets_at <= clock_timestamp() THEN 1 ELSE rate.attempts + 1 END,
      resets_at = CASE WHEN rate.resets_at <= clock_timestamp()
        THEN clock_timestamp() + $3 * interval '1 second' ELSE rate.resets_at END
    WHERE rate.resets_at <= clock_timestamp() OR rate.attempts < $4
    RETURNING 1
  `, [scope, key, seconds, limit])
  if (result.rowCount) return 0
  const { rows: [row] } = await db.query(`
    SELECT GREATEST(1, CEIL(EXTRACT(EPOCH FROM resets_at - clock_timestamp())))::int AS retry_after
    FROM auth_rate_limits WHERE scope = $1 AND subject_digest = $2
  `, [scope, key])
  return row?.retry_after ?? 1
}
