import { readFile } from 'node:fs/promises'
import { pool } from '../src/db/pool.js'

try {
  await pool.query(await readFile(new URL('../migrations/006_add_razorpay_payment_mode.sql', import.meta.url), 'utf8'))
  console.log('Razorpay payment mode schema is ready.')
} catch (error) {
  console.error('Payment mode migration failed:', error.code || error.name)
  process.exitCode = 1
} finally {
  await pool.end()
}
