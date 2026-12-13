import { useEffect, useState } from 'react'
import { get } from '../api/post.js'
import { useCustomer } from '../CustomerSession.jsx'
import { price, useCart } from '../store.jsx'

export default function OrderConfirmation({ orderId }) {
  return <main id="main" className="theme-light">
    <div className="container confirmation-page">
      <OrderDetails key={orderId} orderId={orderId} />
    </div>
  </main>
}

function OrderDetails({ orderId }) {
  const { customer, setCustomer, openAuth, error: sessionError, retry: retrySession } = useCustomer()
  const { clear, count } = useCart()
  const [confirmation, setConfirmation] = useState(null)
  const customerId = customer?.id
  const order = confirmation?.customerId === customerId ? confirmation?.order : null
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [bagCleared, setBagCleared] = useState(false)

  useEffect(() => {
    if (!customerId || !orderId) return
    const controller = new AbortController()
    get('/api/orders/' + encodeURIComponent(orderId), controller.signal).then(result => {
      if (!controller.signal.aborted) setConfirmation({ customerId, order: result })
    }).catch(error => {
      if (controller.signal.aborted) return
      if (error.code === 'SESSION_REQUIRED') setCustomer(null)
      else setError(error.message)
    })
    return () => controller.abort()
  }, [customerId, orderId, attempt, setCustomer])

  if (!orderId || customer === null || sessionError || error || order?.status !== 'paid') {
    return <section className="summary-card confirmation-message">
      <h1>Order confirmation</h1>
      {!orderId ? <p>Open checkout to view your order status.</p>
        : customer === null ? <>
          <p>Sign in to view your order confirmation.</p>
          <button type="button" className="btn btn--gold" aria-haspopup="dialog"
            onClick={event => openAuth({ trigger: event.currentTarget })}>Sign in</button>
        </> : sessionError ? <>
          <p role="alert">{sessionError}</p>
          <button type="button" className="btn btn--outline" onClick={retrySession}>Try again</button>
        </> : error ? <>
          <p role="alert">{error}</p>
          <button type="button" className="btn btn--outline" onClick={() => {
            setError('')
            setAttempt(value => value + 1)
          }}>Try again</button>
        </> : !order ? <p role="status">Checking your order…</p>
          : <p>Payment is still unconfirmed for this order.</p>}
      {(!orderId || order || error) && <a className="link-underline" href="/checkout">Back to checkout</a>}
    </section>
  }

  return <>
    <header className="confirmation-header">
      <span className="confirmation-check" aria-hidden="true">✓</span>
      <h1>Thank you for your order</h1>
      <p>Payment received. Your order is confirmed.</p>
    </header>
    <section className="summary-card confirmation-summary" aria-labelledby="confirmation-summary">
      <h2 id="confirmation-summary">Order summary</h2>
      <p className="confirmation-reference">Order reference <span>{order.receipt}</span></p>
      <ul className="checkout-products" aria-label="Items ordered">
        {order.items?.map(item => <li key={item.sku}>
          <div><strong>{item.name}</strong><p>{item.size} · Qty {item.quantity}</p></div>
          <span>{price(item.amount / 100)}</span>
        </li>)}
      </ul>
      {order.shipping !== undefined && <div className="summary-row">
        <span>Shipping</span><span>{order.shipping ? price(order.shipping / 100) : 'Free'}</span>
      </div>}
      <div className="summary-row summary-row--total"><span>Total paid</span><strong>{price(order.amount / 100)}</strong></div>
    </section>
    <div className="confirmation-actions">
      <a className="btn btn--gold" href="/shop">Continue shopping</a>
      {count > 0 && <button type="button" className="btn btn--outline" onClick={() => {
        clear()
        setBagCleared(true)
      }}>Clear my bag</button>}
    </div>
    {bagCleared && <p role="status" className="confirmation-feedback">Your bag has been cleared.</p>}
  </>
}
