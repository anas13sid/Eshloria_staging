import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const directory = process.env.ESHLORIA_DATA_DIR || join(homedir(), '.eshloria')
export function read(key) {
  try { return JSON.parse(readFileSync(join(directory, key), 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
}
export function save(key, data) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const tmp = join(directory, randomUUID())
  writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 })
  renameSync(tmp, join(directory, key))
}
export function legacyOrders() {
  try { return readdirSync(directory).filter(key => /^[a-f0-9-]{36}$/.test(key)).map(reference => {
    const order = read(reference)
    return { reference, paid: order.paid, total: order.quote.totalPaise / 100, history: true }
  }) } catch (error) { if (error.code === 'ENOENT') return []; throw error }
}
