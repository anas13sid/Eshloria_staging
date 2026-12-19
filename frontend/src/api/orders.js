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
const submittedKey = 'eshloria_payment_submitted'
export const markSubmitted = reference => store(submittedKey, reference)
export const wasSubmitted = reference => Boolean(reference && stored(submittedKey) === reference)
export function rememberOrder(reference) {
  if (!reference) markSubmitted(null)
  store(checkoutReference, reference)
}
export const forgetCheckoutAttempt = () => store(checkoutAttempt, null)

export function checkoutAttemptKey(quoteKey) {
  const previous = stored(checkoutAttempt)
  const prefix = quoteKey + ':'
  if (previous?.startsWith(prefix)) return previous.slice(prefix.length)
  const key = crypto.randomUUID()
  store(checkoutAttempt, prefix + key)
  return key
}

const draftKey = 'eshloria_checkout_draft'
export const clearDraft = () => store(draftKey, null)

export function readDraft(account) {
  if (account === undefined) return {}
  try {
    const saved = JSON.parse(stored(draftKey))
    if (saved?.owner === (account?.id ?? null)) return saved.fields
  } catch { /* Ignore invalid browser data. */ }
  return {}
}

export function saveDraft(account, form) {
  if (account === undefined) return
  const data = new FormData(form)
  const fields = {}
  for (const key of ['email', 'name', 'phone', 'pincode', 'state', 'district', 'postOffice', 'city', 'house', 'locality']) {
    if (data.has(key)) fields[key] = data.get(key)
  }
  store(draftKey, JSON.stringify({ owner: account?.id ?? null, fields }))
}
