import { useEffect, useRef, useState } from 'react'
import { get, post } from '../api/post.js'
import { checkoutAttemptKey, currentOrderReference, forgetCheckoutAttempt, rememberOrder } from '../api/orders.js'
import { useCustomer } from '../CustomerSession.jsx'
import { price, whatsappUrl } from '../store.jsx'
import { useStorefrontNavigate } from '../navigation.jsx'

function Field({ label, name, multiline, ...props }) {
  const Input = multiline ? 'textarea' : 'input'
  return (
    <label className="field field--full">
      <span className="font-medium">{label}</span>
      <Input name={name} {...props} />
    </label>
  )
}

export function ContactForm() {
  function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const message = [
      'Hi Eshloria!', `Name: ${fields.get('name').trim()}`,
      fields.get('email') && `Email: ${fields.get('email')}`,
      '', fields.get('message').trim(),
    ].join('\n')
    window.open(whatsappUrl(message), '_blank', 'noopener')
  }

  return (
    <form id="contact-form" className="form-grid" onSubmit={submit}>
      <Field label="Your name" name="name" autoComplete="name" placeholder="e.g. Ananya" required minLength={2} />
      <Field label="Email (optional)" name="email" type="email" autoComplete="email" placeholder="you@example.com" />
      <Field label="Message" name="message" placeholder="How can we help?" required minLength={5} multiline />
      <button className="btn btn--whatsapp btn--block" type="submit">Send on WhatsApp</button>
    </form>
  )
}

let checkoutScript
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve()
  if (!checkoutScript) checkoutScript = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.onload = resolve
    script.onerror = () => {
      checkoutScript = null
      script.remove()
      reject(new Error('Could not load Razorpay. Try again.'))
    }
    document.head.appendChild(script)
  })
  return checkoutScript
}

const paymentStatus = {
  paid: 'Opening your order confirmation…',
  pending: 'Waiting for payment confirmation.',
  expired: 'The stock hold expired. You can start a new checkout.',
  cancelled: 'This order was cancelled.',
  payment_review: 'Your payment needs review. Contact support with the order reference.',
}

const paymentFailureMessages = new Map([
  ['insufficient_fund', 'There weren’t enough funds to complete the payment. Try another payment method.'],
  ['card_declined', 'Your bank declined the card. Try another payment method.'],
  ['card_disabled_for_online_payments', 'This card isn’t enabled for online payments. Try another payment method.'],
  ['card_number_invalid', 'The card number is invalid. Check it and try again.'],
  ['gateway_technical_error', 'There was a temporary payment issue. Try again in a moment.'],
  ['authentication_failed', 'Payment authentication failed. Check your verification details and try again.'],
  ['payment_timed_out', 'The payment timed out. Try again.'],
  ['payment_cancelled', 'The payment was cancelled.'],
])

export default function Checkout({ quote, resumeOrder, onStartOver, onQuoteChange }) {
  const navigate = useStorefrontNavigate()
  const { customer: account, setCustomer, openAuth } = useCustomer()
  const [savedOrder, setSavedOrder] = useState(() => resumeOrder ?? currentOrderReference())
  const [order, setOrder] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [detailsUnavailable, setDetailsUnavailable] = useState(false)
  const lock = useRef(false)
  const paymentAttempt = useRef(null)
  const orderReference = order?.receipt ?? savedOrder
  const isPending = orderReference && (!order || (order.status === 'pending' && !order.paymentModeChanged))
  const accountId = account?.id

  useEffect(() => {
    if (order?.status !== 'paid') return
    rememberOrder(null)
    forgetCheckoutAttempt()
    navigate('/thank-you?order=' + encodeURIComponent(order.receipt), { replace: true })
  }, [navigate, order])

  useEffect(() => {
    if (!isPending) return
    const controller = new AbortController()
    let timer
    async function refresh() {
      try {
        const current = await get('/api/orders/' + orderReference, controller.signal)
        if (!controller.signal.aborted) {
          setOrder(previous => previous?.status === 'paid' ? previous : current)
          setDetailsUnavailable(false)
          if (current.status !== 'pending') {
            setMessage('')
            return
          }
        }
      } catch (error) {
        if (controller.signal.aborted) return
        if (error.status === 401 || error.status === 404) {
          setDetailsUnavailable(true)
          setMessage('')
          return
        }
        setMessage(error.message)
      }
      if (!controller.signal.aborted) timer = setTimeout(refresh, 5000)
    }
    refresh()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [accountId, isPending, orderReference])

  function handleError(error) {
    if (error.code === 'RECEIPT_EMAIL_REQUIRED' && account) setCustomer(null)
    if (error.code === 'QUOTE_CHANGED' && error.quote) onQuoteChange?.(error.quote)
    if (['QUOTE_CHANGED', 'IDEMPOTENCY_CONFLICT'].includes(error.code)) {
      forgetCheckoutAttempt()
      paymentAttempt.current = null
    }
    setMessage(error.message)
  }

  function release() {
    lock.current = false
    setBusy(false)
  }

  async function verify(receipt, result) {
    setSubmitted(true)
    setMessage('')
    try {
      setOrder(await post('/api/payments/verify', {
        receipt,
        paymentId: result.razorpay_payment_id,
        razorpayOrderId: result.razorpay_order_id,
        signature: result.razorpay_signature,
      }))
    } catch (error) {
      handleError(error)
    } finally {
      release()
    }
  }

  async function openPayment(payment, customer) {
    await loadCheckout()
    let receivedSuccess = false
    const checkout = new window.Razorpay({
      key: payment.key,
      order_id: payment.orderId,
      amount: payment.amount,
      currency: 'INR',
      name: 'Eshloria',
      ...(customer ? { prefill: { name: customer.name, contact: customer.phone } } : {}),
      modal: { ondismiss: release },
      handler(result) {
        receivedSuccess = true
        verify(payment.receipt, result)
      },
    })
    checkout.on('payment.failed', response => {
      if (receivedSuccess) return
      const reason = paymentFailureMessages.get(response?.error?.reason)
      setMessage((reason ?? 'Payment didn’t go through.') + ' You can retry with the same order.')
    })
    checkout.open()
  }

  async function submit(event) {
    event.preventDefault()
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setMessage('')
    const customer = Object.fromEntries(new FormData(event.currentTarget))
    try {
      paymentAttempt.current ??= checkoutAttemptKey(quote.quoteKey)
      await post('/api/checkout/session', {})
      const created = await post('/api/payments/create', {
        items: quote.lines.map(({ skuId, qty }) => ({ skuId, qty })),
        customer,
        totalPaise: quote.totalPaise,
        quoteKey: quote.quoteKey,
      }, { 'Idempotency-Key': paymentAttempt.current })
      rememberOrder(created.receipt)
      setOrder(created)
      if (created.orderId) await openPayment(created, customer)
      else release()
    } catch (error) {
      release()
      handleError(error)
    }
  }

  async function resumePayment() {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setMessage('')
    try {
      const current = await get('/api/orders/' + orderReference)
      setOrder(current)
      if (current.orderId) await openPayment(current)
      else release()
    } catch (error) {
      release()
      handleError(error)
    }
  }

  function startOver() {
    rememberOrder(null)
    forgetCheckoutAttempt()
    paymentAttempt.current = null
    setSavedOrder(null)
    setOrder(null)
    setSubmitted(false)
    setDetailsUnavailable(false)
    setMessage('')
    onStartOver?.()
  }

  return <section id="checkout" className="checkout-section">
    <h2 id="delivery-heading" tabIndex={-1}>{orderReference ? 'Payment status' : 'Delivery and payment'}</h2>
    {orderReference ? <>
      <p role="status">{detailsUnavailable
        ? 'Open the order in the browser you used to check out. If you already paid, check your confirmation email or contact support before trying again.'
        : order?.paymentModeChanged ? 'This checkout was started in a different payment mode.' :
        order ? paymentStatus[order.status] : 'Checking payment status…'}</p>
      <p>Order reference {orderReference}</p>
      {order && <p>Order total {price(order.amount / 100)}</p>}
      {!detailsUnavailable && isPending && order?.orderId && !submitted && <button type="button" className="btn btn--gold"
        disabled={busy} onClick={resumePayment}>Continue to Razorpay</button>}
      {detailsUnavailable && <button type="button" className="btn btn--outline" disabled={busy} aria-haspopup="dialog"
        onClick={event => openAuth({ checkout: true, trigger: event.currentTarget })}>Sign in for an account order</button>}
      {(detailsUnavailable || order?.paymentModeChanged || ['expired', 'cancelled'].includes(order?.status)) &&
        <button type="button" className="btn btn--outline" disabled={busy} onClick={startOver}>Return to checkout</button>}
    </> : <>
      {account ? <p>Order confirmation will be sent to {account.email}.</p> : <p>
        You can check out as a guest. <button className="link-underline" id="checkout-sign-in" type="button"
          disabled={busy} aria-haspopup="dialog"
          onClick={event => openAuth({ checkout: true, trigger: event.currentTarget })}>Sign in or create an account</button>
      </p>}
      <form className="form-grid" onSubmit={submit}>
        {!account && <Field label="Email for order confirmation" name="email" type="email" autoComplete="email" required maxLength={254} />}
        <Field label="Full name" name="name" required minLength={2} autoComplete="name" />
        <Field label="Delivery mobile number" name="phone" type="tel" autoComplete="tel-national" required
          pattern="[6-9][0-9]{9}" maxLength={10} title="Enter a 10-digit Indian mobile number without +91" />
        <Field label="Delivery address" name="address" multiline required minLength={10} autoComplete="street-address" />
        <Field label="Pincode" name="pincode" required pattern="[1-9][0-9]{5}" />
        <button className="btn btn--gold" disabled={busy}>Pay {price(quote.totalPaise / 100)} with Razorpay</button>
      </form>
    </>}
    {message && <p role="alert">{message}</p>}
  </section>
}
