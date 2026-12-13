import { useEffect, useState } from 'react'
import { get } from '../api/post.js'
import { price } from '../store.jsx'

export const orderStatuses = { pending: 'Pending', paid: 'Paid', expired: 'Expired', cancelled: 'Cancelled', payment_review: 'Payment review' }
export const orderDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })
export const orderProducts = items => items?.map(item => `${item.name} · ${item.size} × ${item.quantity}`).join(', ')

export function useOrderData(path) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    get(path, controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult({ path, data }) })
      .catch(error => { if (!controller.signal.aborted) setResult({ path, error: error.message }) })
    return () => controller.abort()
  }, [path, attempt])

  function retry() {
    setResult(null)
    setAttempt(value => value + 1)
  }
  return { ...(result?.path === path ? result : null), retry }
}

export function RecordStatus({ state, loading }) {
  if (state.error) return <div>
    <p role="alert">{state.error}</p>
    <button type="button" className="btn btn--outline" onClick={state.retry}>Try again</button>
  </div>
  return <p role="status">{loading}</p>
}

export function HistoryPagination({ page, hasMore, setPage }) {
  if (page === 1 && !hasMore) return null
  return <div className="history-pagination" aria-label="Pagination">
    <button type="button" className="btn btn--outline" disabled={page === 1}
      onClick={() => setPage(page - 1)}>Previous</button>
    <span>Page {page}</span>
    <button type="button" className="btn btn--outline" disabled={!hasMore}
      onClick={() => setPage(page + 1)}>Next</button>
  </div>
}

export default function OrderHistory() {
  const [page, setPage] = useState(1)
  const state = useOrderData('/api/orders?page=' + page)
  return <section className="checkout-section account-orders">
    <h2>Order history</h2>
    {!state.data ? <RecordStatus state={state} loading="Loading orders…" /> : <>
      {state.data.items.length ? <ul>{state.data.items.map(order => <li key={order.reference}>
        <div><strong>{orderProducts(order.items) || 'Order'}</strong><span>{orderStatuses[order.status]} · {price(order.total)}</span></div>
        <p>Placed {orderDate.format(new Date(order.placedAt))}</p>
        {order.paid && <a className="link-underline" href={'/thank-you?order=' + encodeURIComponent(order.reference)}>View confirmation</a>}
      </li>)}</ul> : <p>No orders on this page.</p>}
      <HistoryPagination page={page} hasMore={state.data.hasMore} setPage={setPage} />
    </>}
  </section>
}
