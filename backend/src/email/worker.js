import { randomUUID } from 'node:crypto'
import { orderConfirmationMessage } from './order-confirmation.js'

async function claim(db) {
  const { rows: [job] } = await db.query(`
    WITH next_job AS (
      SELECT id FROM email_outbox
      WHERE order_id IS NOT NULL AND status = 'pending' AND next_attempt_at <= now()
        AND (lease_until IS NULL OR lease_until <= now())
      ORDER BY next_attempt_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    UPDATE email_outbox e
    SET lease_token = $1, lease_until = now() + interval '5 minutes', attempt_count = e.attempt_count + 1
    FROM next_job WHERE e.id = next_job.id
    RETURNING e.id, e.order_id, e.delivery_key, e.recipient_email, e.lease_token, e.attempt_count
  `, [randomUUID()])
  return job
}

async function buildMessage(db, job) {
  const { rows: [order] } = await db.query(`
    SELECT o.public_id, o.paid_at, o.total_paise, o.shipping_paise, o.recipient_name, o.customer_id IS NULL AS guest,
      (SELECT p.payment_mode FROM payment_orders p WHERE p.order_id = o.id ORDER BY p.id DESC LIMIT 1) AS payment_mode
    FROM orders o WHERE o.id = $1 AND o.status = 'paid'
  `, [job.order_id])
  if (!order) throw new Error('Confirmation requires a paid order')
  const { rows: lines } = await db.query(`
    SELECT product_name, pack_label, quantity,
      unit_price_paise * quantity - discount_paise + tax_added_paise AS total_paise
    FROM order_lines WHERE order_id = $1 ORDER BY id
  `, [job.order_id])
  if (!lines.length) throw new Error('Confirmation requires order lines')
  return orderConfirmationMessage({ ...order, ...job }, lines)
}

async function deliver(db, send, job) {
  let messageId
  try {
    const message = await buildMessage(db, job)
    const response = await send(message)
    if (!response?.accepted?.length) throw new Error('SMTP did not accept the confirmation')
    messageId = response.messageId || message.messageId
  } catch (error) {
    const failed = job.attempt_count >= 8
    const code = typeof error.code === 'string' && /^[A-Z0-9_]{1,40}$/.test(error.code) ? error.code : 'ORDER_EMAIL_FAILED'
    const seconds = Math.min(60 * 2 ** (job.attempt_count - 1), 3600)
    await db.query(`
      UPDATE email_outbox SET status = $1, next_attempt_at = now() + $2 * interval '1 second',
        last_error_code = $3, lease_token = NULL, lease_until = NULL
      WHERE id = $4 AND lease_token = $5
    `, [failed ? 'failed' : 'pending', seconds, code, job.id, job.lease_token])
    if (failed) console.error('Order confirmation exhausted SMTP retries', job.id, code)
    return
  }

  // If delivery succeeds but this write fails, the lease allows a later retry with the same Message-ID.
  await db.query(`
    UPDATE email_outbox SET status = 'sent', sent_at = now(), provider_message_ref = $1,
      last_error_code = NULL, lease_token = NULL, lease_until = NULL
    WHERE id = $2 AND lease_token = $3
  `, [messageId, job.id, job.lease_token])
}

export async function runOrderEmailWorker(db, send) {
  for (let index = 0; index < 8; index++) {
    const job = await claim(db)
    if (!job) return
    await deliver(db, send, job)
  }
}

export function startOrderEmailWorker(db, send) {
  if (!send) return
  let running = false
  const timer = setInterval(async () => {
    if (running) return
    running = true
    try {
      await runOrderEmailWorker(db, send)
    } catch (error) {
      console.error('Order confirmation worker interrupted', error.code || error.name)
    } finally {
      running = false
    }
  }, 5000)
  timer.unref()
}
