import { useEffect, useState } from 'react'
import { useCatalog } from '../api/useCatalog.js'
import { useCustomer } from '../CustomerSession.jsx'
import { currentOrderReference, forgetCheckoutAttempt, rememberOrder } from '../api/orders.js'
import { discounted, price, productUrl, useCart } from '../store.jsx'
import { Quantity } from './Shop.jsx'
import BagIcon from '../components/BagIcon.jsx'

import Checkout from './Checkout.jsx'

function SummaryRow({ label, children, variant }) {
  return <div className={variant ? `summary-row summary-row--${variant}` : 'summary-row'}><span>{label}</span><span>{children}</span></div>
}

export function CartPage() {
  const { items, count, ready, setQty, remove } = useCart()
  const { catalog, status, retry } = useCatalog(ready && count > 0)
  const byId = new Map(catalog.map(product => [product.id, product]))
  const lines = items.map(item => ({ ...item, product: byId.get(item.id) }))
  const unavailable = lines.filter(line => !line.product?.inStock)
  const available = lines.filter(line => line.product?.inStock)
  return (
    <main className="theme-light" id="main">
      <section className="page-header"><div className="container"><h1>Your <em>Bag</em></h1></div></section>
      <div className="container" id="cart-root">
        {!ready ? <p className="cart-empty" role="status">Loading your bag…</p> : !count ? (
          <div className="cart-empty"><BagIcon /><h2>Your bag is empty</h2>
            <p>Looks like you haven’t added anything yet.</p><a className="btn btn--gold" href="/shop">Start Shopping</a>
          </div>
        ) : status === 'error' ? <div className="cart-empty">
          <p role="alert">We couldn’t check the products in your bag.</p>
          <button className="btn btn--outline" onClick={retry}>Try again</button>
        </div> : status === 'loading' ? <p role="status">Checking prices and availability…</p> : <div className="cart-layout">
          <div>
            <ul className="cart-items" aria-label="Items in your bag">{unavailable.map(({ id, product, qty }) => (
              <li className="cart-item" key={id}>
                <div><h3>{product?.name || `Product #${id}`}</h3>
                  <p>{qty} in bag · {product ? 'Out of stock' : 'No longer available'}</p>
                  <button className="remove-btn" onClick={() => remove(id)}>Remove</button>
                </div>
              </li>
            ))}
            {available.map(({ id, product, qty }) => (
              <li className="cart-item" key={id}>
                <a className="cart-item__img" href={productUrl(id)}><img src={product.image} alt={product.imageAlt} width="110" height="110" /></a>
                <div>
                  <h3 className="cart-item__name"><a href={productUrl(id)}>{product.name}</a></h3>
                  <p className="cart-item__meta">{product.tagline} · {product.size} · {discounted(product) && <s>{price(product.mrp)} </s>}{price(product.price)}</p>
                  <div className="cart-item__row">
                    <Quantity value={qty} label={`Quantity for ${product.name}`} onChange={value => setQty(id, value)} />
                    <span className="cart-item__total">{price(qty * product.price)}</span>
                  </div>
                  <button className="remove-btn" type="button" aria-label={`Remove ${product.name}`} onClick={() => remove(id)}>Remove</button>
                </div>
              </li>
            ))}</ul>
            <a className="link-underline" href="/shop">Continue shopping</a>
          </div>
          {unavailable.length ? <p role="status">Remove unavailable items to continue to checkout.</p> : <QuotedCheckout key={JSON.stringify(items)} items={items} count={count} />}
        </div>}
      </div>
    </main>
  )
}

export function CheckoutPage() {
  const { items, count, ready } = useCart()
  const { customer, error, openAuth } = useCustomer()
  const [resumeOrder, setResumeOrder] = useState(() => typeof window === 'undefined' ? null : currentOrderReference())
  const guestWithItems = ready && (count > 0 || resumeOrder) && customer === null && !error

  function startOver() {
    rememberOrder(null)
    forgetCheckoutAttempt()
    setResumeOrder(null)
  }

  useEffect(() => {
    if (guestWithItems) openAuth({ checkout: true })
  }, [guestWithItems, openAuth])

  return <main className="theme-light" id="main">
    <section className="page-header"><div className="container"><h1>Checkout</h1></div></section>
    <div className="container checkout-page">
      <a className="link-underline" id="checkout-back-to-bag" href="/cart">Back to bag</a>
      {resumeOrder ? <CheckoutAccess resumeOrder={resumeOrder} onStartOver={startOver} />
        : !ready ? <p role="status">Loading your bag…</p> : !count ?
        <div className="cart-empty"><h2>Your bag is empty</h2><a className="btn btn--gold" href="/shop">Start shopping</a></div>
        : <QuotedCheckout key={JSON.stringify(items)} items={items} count={count} paymentPage />}
    </div>
  </main>
}

function QuotedCheckout({ items, count, paymentPage = false }) {
  const [quote, setQuote] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch('/api/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: items.map(({ skuId, id, qty }) => skuId ? { skuId, qty } : { id, qty }) }),
          signal: controller.signal,
        })
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'Quote unavailable')
        if (!controller.signal.aborted) setQuote(result)
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause.message)
      }
    }
    load()
    return () => controller.abort()
  }, [items, attempt])
  if (error) return <aside><p role="alert">Couldn’t confirm your total. {error}</p>
    <button className="btn btn--outline" onClick={() => { setError(''); setAttempt(value => value + 1) }}>Try again</button></aside>
  if (!quote) return <p role="status">Confirming your total…</p>
  const subtotal = quote.subtotalPaise / 100
  const mrp = quote.mrpPaise / 100
  const shipping = quote.shippingPaise / 100
  const total = quote.totalPaise / 100
  return (<div className={paymentPage ? "checkout-columns" : "cart-aside"}>
            <div className="summary-card">
              <h2>Order Summary</h2>
              {paymentPage && <ul className="checkout-products" aria-label="Products in your order">
                {quote.lines.map(line => <li key={line.skuId}>
                  <div><strong>{line.name}</strong><p>{line.size} · Qty {line.qty}</p></div>
                  <span>{price(line.amountPaise / 100)}</span>
                </li>)}
              </ul>}
              {mrp > subtotal && <>
                <SummaryRow label="MRP total" variant="mrp">{price(mrp)}</SummaryRow>
                <SummaryRow label="Launch discount" variant="discount">−{price(mrp - subtotal)}</SummaryRow>
              </>}
              <SummaryRow label={`Subtotal (${count} ${count === 1 ? 'item' : 'items'})`}>{price(subtotal)}</SummaryRow>
              <SummaryRow label="Shipping">{shipping ? price(shipping) : <span className="free-tag">FREE</span>}</SummaryRow>
              <SummaryRow label="Total" variant="total">{price(total)}</SummaryRow>
            </div>
            {paymentPage ? <CheckoutAccess quote={quote} onQuoteChange={setQuote}
              onStartOver={() => setAttempt(value => value + 1)} />
              : <a className="btn btn--gold btn--block" href="/checkout">Checkout</a>}
          </div>)
}

function CheckoutAccess(props) {
  const { customer, setCustomer, error, retry, openAuth } = useCustomer()
  const [expired, setExpired] = useState(false)
  if (error) return <section className="checkout-section">
    <p role="alert">{error}</p>
    <button className="btn btn--outline" onClick={retry}>Try again</button>
  </section>
  if (customer === undefined) return <p role="status">Checking your session…</p>
  if (!customer) return <section className="checkout-section">
    <p role="status">{expired ? 'Your session expired. Sign in to continue with your bag.'
      : 'Sign in or create an account to continue to delivery.'}</p>
    <button className="btn btn--gold" id="checkout-sign-in" type="button" aria-haspopup="dialog"
      onClick={event => openAuth({ checkout: true, trigger: event.currentTarget })}>Sign in to continue</button>
  </section>
  return <Checkout {...props} resumeOrder={props.resumeOrder ?? currentOrderReference()} onSessionExpired={() => {
    setExpired(true)
    setCustomer(null)
  }} />
}
