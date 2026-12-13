const checkoutReference = 'eshloria_checkout_order'
const checkoutAttempt = 'eshloria_checkout_attempt'

function stored(key) {
  try { return sessionStorage.getItem(key) }
  catch { return null }
}

function store(key, value) {
  try {
    if (value) sessionStorage.setItem(key, value)
    else sessionStorage.removeItem(key)
  } catch {
    // Checkout can continue if browser storage is unavailable.
  }
}

export const currentOrderReference = () => stored(checkoutReference)
export const rememberOrder = reference => store(checkoutReference, reference)
export const forgetCheckoutAttempt = () => store(checkoutAttempt, null)

export function checkoutAttemptKey(quoteKey) {
  const previous = stored(checkoutAttempt)
  const prefix = quoteKey + ':'
  if (previous?.startsWith(prefix)) return previous.slice(prefix.length)
  const key = crypto.randomUUID()
  store(checkoutAttempt, prefix + key)
  return key
}
