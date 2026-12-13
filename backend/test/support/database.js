import { randomBytes } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import pg from 'pg'

export async function database(t) {
  if (process.env.AUTH_TEST_DATABASE_URL) {
    const options = { connectionString: process.env.AUTH_TEST_DATABASE_URL }
    const admin = new pg.Pool(options)
    const schema = 'eshloria_test_' + randomBytes(8).toString('hex')
    await admin.query(`CREATE SCHEMA ${schema}`)
    const db = new pg.Pool({ ...options, options: `-c search_path=${schema}` })
    t.after(async () => {
      await db.end()
      await admin.query(`DROP SCHEMA ${schema} CASCADE`)
      await admin.end()
    })
    return db
  }

  const engine = new PGlite()
  t.after(() => engine.close())
  // The embedded database has one connection. Queue requests until a transaction releases it.
  let tail = Promise.resolve()
  async function connect() {
    const ready = tail
    let release
    tail = new Promise(resolve => { release = resolve })
    await ready
    return {
      async query(sql, values) {
        if (!values) return (await engine.exec(sql)).at(-1)
        const result = await engine.query(sql, values)
        return { ...result, rowCount: result.rowCount ?? result.affectedRows }
      },
      release,
    }
  }
  return {
    connect,
    async query(sql, values) {
      const client = await connect()
      try { return await client.query(sql, values) }
      finally { client.release() }
    },
  }
}

