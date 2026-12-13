import { readFile } from 'node:fs/promises'
import { pool } from '../src/db/pool.js'

try {
  await pool.query(await readFile(new URL('../migrations/006_add_razorpay_payment_mode.sql', import.meta.url), 'utf8'))
  await pool.query(await readFile(new URL('../migrations/007_allow_refunded_payment_attempts.sql', import.meta.url), 'utf8'))
  console.log('Razorpay payment schema is ready (migrations 006 and 007).')
} catch (error) {
  console.error('Payment migration failed:', error.code || error.name)
  process.exitCode = 1
} finally {
  await pool.end()
}
