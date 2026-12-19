import { createHash } from 'node:crypto'
import { STORE_SETTINGS } from '../../frontend/src/catalog.js'
import { catalogRows } from './catalog.js'
import { isUuid, jsonBody, RequestError, sendError, sendJson } from './http.js'

export function normalizeItems(items) {
  if (!Array.isArray(items) || !items.length || items.length > 50) throw new RequestError(400, 'Check the items in your bag.')
  return items.map(item => {
    const { skuId, id, qty } = item ?? {}
    if ((!isUuid(skuId) && !(Number.isSafeInteger(id) && id > 0)) || !Number.isInteger(qty) || qty < 1 || qty > 10) {
      throw new RequestError(400, 'Check the items and quantities in your bag.')
    }
    return isUuid(skuId) ? { skuId: skuId.toLowerCase(), qty } : { id, qty }
  })
}

export async function buildQuote(db, items, lock = false) {
  const catalog = await catalogRows(db, {
    skuIds: items.flatMap(item => item.skuId ? [item.skuId] : []),
    legacyIds: items.flatMap(item => item.id ? [item.id] : []),
    lock,
  })
  const seen = new Set()
  const lines = items.map((item, requestIndex) => {
    const row = catalog.find(product => item.skuId ? product.sku_uuid === item.skuId : product.code === 'LEGACY-' + item.id)
    if (!row || !row.sale_enabled || row.on_hand - row.reserved < item.qty) {
      throw new RequestError(409, 'An item is unavailable at that quantity. Review your bag.')
    }
    if (seen.has(row.sku_uuid)) throw new RequestError(400, 'An item appears twice in the bag.')
    seen.add(row.sku_uuid)
    const unitPaise = Number(row.price_paise)
    const unitMrpPaise = row.mrp_paise === null ? null : Number(row.mrp_paise)
    const amountPaise = unitPaise * item.qty
    if (!Number.isSafeInteger(amountPaise) || (unitMrpPaise !== null && !Number.isSafeInteger(unitMrpPaise * item.qty))) {
      throw new RequestError(409, 'This item is unavailable for checkout.')
    }
    return { row, requestIndex, skuId: row.sku_uuid, qty: item.qty, name: row.name, size: row.pack_label, unitPaise, unitMrpPaise, amountPaise }
  })
  lines.sort((a, b) => a.skuId.localeCompare(b.skuId))
  const subtotalPaise = lines.reduce((sum, line) => sum + line.amountPaise, 0)
  const mrpPaise = lines.reduce((sum, line) => sum + line.qty * (line.unitMrpPaise ?? line.unitPaise), 0)
  const shippingPaise = Math.round(STORE_SETTINGS.shippingFee * 100)
  const totalPaise = subtotalPaise + shippingPaise
  if (!Number.isSafeInteger(totalPaise) || !Number.isSafeInteger(mrpPaise)) throw new RequestError(409, 'The bag total is unavailable.')
  const quoteKey = createHash('sha256').update(JSON.stringify([
    shippingPaise, lines.map(line => [line.skuId, line.qty, line.unitPaise, line.unitMrpPaise]),
  ])).digest('hex')
  return { lines, subtotalPaise, mrpPaise, shippingPaise, totalPaise, quoteKey }
}

export function publicQuote(quote) {
  return { ...quote, lines: quote.lines.map(({ row, ...line }) => line) }
}

export async function serveQuote(db, request, response) {
  try {
    if (request.method !== 'POST') throw new RequestError(405, 'Use POST to request a quote.')
    const input = await jsonBody(request)
    sendJson(response, 200, publicQuote(await buildQuote(db, normalizeItems(input.items))))
  } catch (error) {
    sendError(response, error)
  }
}
