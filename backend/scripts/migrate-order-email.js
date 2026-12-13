import { readFile } from 'node:fs/promises'
import { pool } from '../src/db/pool.js'

try {
  const { rows: [schema] } = await pool.query("SELECT to_regclass('email_outbox') IS NOT NULL AS ready")
  if (!schema.ready) throw new Error('Apply commerce migration 003 before migrating the email outbox.')
  await pool.query(await readFile(new URL('../migrations/005_add_order_confirmation_outbox.sql', import.meta.url), 'utf8'))
  console.log('Order confirmation email outbox is ready.')
} catch (error) {
  console.error('Order email migration failed:', error.code || error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
