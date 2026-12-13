import { PRODUCTS } from '../../frontend/src/catalog.js'
import { initializeCatalog } from '../src/catalog-seed.js'
import { read } from '../src/commerce.js'
import { pool } from '../src/db/pool.js'

try {
  await initializeCatalog(pool, {
    email: process.env.ADMIN_EMAIL?.trim().toLowerCase(),
    products: PRODUCTS,
    legacyPrice: id => read('price-' + id)?.price,
  })
  console.log('Commerce catalog is ready. Enter a stock count and enable sales in Admin → Inventory.')
} catch (error) {
  console.error('Commerce initialization failed:', error.code || error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
