import { readFile } from 'node:fs/promises'
import { pool } from '../src/db/pool.js'

try {
  const { rows: [schema] } = await pool.query(`
    SELECT to_regclass('customers') IS NOT NULL AS customers,
           to_regclass('sessions') IS NOT NULL AS sessions
  `)
  if (!schema.customers || !schema.sessions) {
    throw new Error('Apply commerce migration 003 to this database before running the auth migration.')
  }
  await pool.query(await readFile(new URL('../migrations/004_create_customer_auth.sql', import.meta.url), 'utf8'))
  console.log('Customer authentication schema is ready.')
} catch (error) {
  console.error('Auth migration failed:', error.code || error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
