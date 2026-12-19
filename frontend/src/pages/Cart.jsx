import { useEffect, useState } from 'react'
import { useCatalog } from '../api/useCatalog.js'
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
  const [returned, setReturned] = useState(false)
  const [resumeOrder, setResumeOrder] = useState(() => typeof window === 'undefined' ? null : currentOrderReference())

  function startOver() {
    rememberOrder(null)
    forgetCheckoutAttempt()
    setReturned(true)
    setResumeOrder(null)
  }

  return <main className="theme-light" id="main">
    <div className="container checkout-page">
      <div className="checkout-heading">
        <h1 id="delivery-heading" tabIndex={-1}>Checkout</h1>
        <span id="checkout-account" />
        <a className="link-underline" id="checkout-back-to-bag" href="/cart">Back to bag</a>
      </div>
      {returned && <p role="status">Payment was not completed. You can edit your details and try again.</p>}
      {resumeOrder ? <Checkout resumeOrder={resumeOrder} onStartOver={startOver} />
        : !ready ? <p role="status">Loading your bag…</p> : !count ?
        <div className="cart-empty"><h2>Your bag is empty</h2><a className="btn btn--gold" href="/shop">Start shopping</a></div>
        : <QuotedCheckout items={items} count={count} paymentPage />}
    </div>
  </main>
}

function QuotedCheckout({ items, count, paymentPage = false }) {
  const { setQty } = useCart()
  const [quote, setQuote] = useState(null)
  // Older bags lack SKU UUIDs and older quote responses omit requestIndex.
  const needsCatalog = paymentPage && items.length > 1 && quote?.lines.some(line =>
    line.requestIndex == null && !items.some(item => item.skuId === line.skuId))
  const { catalog, status: catalogStatus, retry: retryCatalog } = useCatalog(needsCatalog)
  const [change, setChange] = useState(null)
  const [quantityError, setQuantityError] = useState('')
  const [locked, setLocked] = useState(false)
  const bagKey = JSON.stringify(items)
  const [confirmed, setConfirmed] = useState(null)
  const updating = !!change || confirmed !== bagKey
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [restored, setRestored] = useState(false)
  useEffect(() => {
    if (change && change.items !== items) {
      setChange(null)
      return
    }
    if (!change && confirmed === bagKey && quote) return
    const proposed = change ? items.map(item => item.id === change.id ? { ...item, qty: change.qty } : item) : items
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch('/api/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: proposed.map(({ skuId, id, qty }) => skuId ? { skuId, qty } : { id, qty }) }),
          signal: controller.signal,
        })
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'Quote unavailable')
        if (controller.signal.aborted) return
        setQuote(result)
        setConfirmed(JSON.stringify(proposed))
        setQuantityError('')
        if (change) {
          setQty(change.id, change.qty)
          setChange(null)
        }
      } catch (cause) {
        if (controller.signal.aborted) return
        if (change) {
          setQuantityError(cause.message + ' Quantity unchanged.')
          setChange(null)
        } else setError(cause.message)
      }
    }
    load()
    return () => controller.abort()
  }, [items, attempt, change])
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
                {quote.lines.map(line => {
                  const product = catalog.find(product => product.skuId === line.skuId)
                  const item = items.find(entry => entry.skuId === line.skuId)
                    ?? (items.length === 1 && quote.lines.length === 1 ? items[0] : undefined)
                    ?? items.find(entry => !entry.skuId && entry.id === product?.id)
                    ?? items[line.requestIndex]
                  return <li key={line.skuId}>
                  <div><strong>{line.name}</strong><p>{line.size}</p>
                    <Quantity value={line.qty} label={line.name + ' ' + line.size + ' quantity'}
                      disabled={locked || updating || !item}
                      onChange={qty => setChange({ items, id: item.id, qty })} />
                  </div>
                  <span>{price(line.amountPaise / 100)}</span>
                </li>})}
              </ul>}
              {needsCatalog && catalogStatus === 'error' && <button type="button" onClick={retryCatalog}>
                Retry loading quantity controls
              </button>}
              {locked && <small>Finish or close payment to edit quantities.</small>}
              {updating && <p role="status">Updating total…</p>}
              {quantityError && <p role="alert">{quantityError}</p>}
              {mrp > subtotal && <>
                <SummaryRow label="MRP total" variant="mrp">{price(mrp)}</SummaryRow>
                <SummaryRow label="Launch discount" variant="discount">−{price(mrp - subtotal)}</SummaryRow>
              </>}
              <SummaryRow label={`Subtotal (${count} ${count === 1 ? 'item' : 'items'})`}>{price(subtotal)}</SummaryRow>
              <SummaryRow label="Shipping">{shipping ? price(shipping) : <span className="free-tag">FREE</span>}</SummaryRow>
              <SummaryRow label="Total" variant="total">{price(total)}</SummaryRow>
            </div>
            {paymentPage ? <Checkout updating={updating} onLockChange={setLocked} restored={restored} quote={quote} onQuoteChange={setQuote}
              onStartOver={() => { setLocked(false); setRestored(true); setQuote(null); setAttempt(value => value + 1) }} />
              : <a className="btn btn--gold btn--block" href="/checkout">Checkout</a>}
          </div>)
}
