import { createHmac, timingSafeEqual } from 'node:crypto'

export function validSignature(secret, message, signature) {
  if (!secret || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false
  const expected = createHmac('sha256', secret).update(message).digest()
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'))
}

export const isProviderOrder = id => typeof id === 'string' && /^order_[a-zA-Z0-9]+$/.test(id)
export const isProviderPayment = id => typeof id === 'string' && /^pay_[a-zA-Z0-9]+$/.test(id)

export function testGateway({ key = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET, fetcher = fetch } = {}) {
  if (!key?.startsWith('rzp_test_') || !secret) return null
  const headers = { Authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64'), 'Content-Type': 'application/json' }
  async function request(path, body) {
    const response = await fetcher('https://api.razorpay.com/v1' + path, {
      method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) throw new Error('Razorpay request failed', { cause: response.status })
    return response.json()
  }

  return {
    key,
    verifyCheckout: (orderId, paymentId, signature) => validSignature(secret, orderId + '|' + paymentId, signature),
    createOrder: order => request('/orders', { receipt: order.merchant_ref, amount: Number(order.total_paise), currency: order.currency }),
    getOrder: id => request('/orders/' + id),
    getPayment: id => request('/payments/' + id),
    async findOrder(receipt) {
      const response = await request('/orders?' + new URLSearchParams({ receipt, count: '100' }))
      if (!Array.isArray(response.items)) throw new Error('Invalid Razorpay order lookup')
      const matches = response.items.filter(order => order.receipt === receipt)
      if (matches.length > 1 || response.items.length >= 100) throw new Error('Razorpay receipt lookup is ambiguous')
      return matches[0] ?? null
    },
    async listPayments(id) {
      const response = await request('/orders/' + id + '/payments')
      if (!Array.isArray(response.items) || response.items.some(payment => payment.order_id !== id)) {
        throw new Error('Invalid Razorpay payment list')
      }
      return response.items
    },
  }
}
