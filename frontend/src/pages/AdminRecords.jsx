import { useState } from 'react'
import { price } from '../store.jsx'
import { HistoryPagination, orderDate, orderProducts, orderStatuses, RecordStatus, useOrderData } from '../components/OrderHistory.jsx'

function RecordFields({ fields }) {
  return <dl className="staff-record-fields">{fields.filter(([, value]) => value != null && value !== '').map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
}

function OrderDetails({ order, openCustomer }) {
  const state = useOrderData('/api/admin/orders/' + order.reference)
  if (!state.data) return <RecordStatus state={state} loading="Loading order details…" />
  const details = state.data
  return <div className="staff-order-details">
    <RecordFields fields={[
      ['Order reference', order.reference],
      ['Placed', orderDate.format(new Date(order.placedAt))],
      ['Paid on', details.paidAt && orderDate.format(new Date(details.paidAt))],
      ['Recipient', details.recipientName],
      ['Delivery address', details.address],
      ['PIN code', details.pincode],
      ['Delivery phone', details.phone],
      ['Receipt email', details.email],
    ]} />
    <ul className="staff-order-lines">{details.lines.map(line => <li key={line.sku}>
      <div><strong>{line.name}</strong><p>{line.size} · {line.sku} · {line.quantity} × {price(line.unitPrice)}</p></div>
      <strong>{price(line.total)}</strong>
    </li>)}</ul>
    <RecordFields fields={[
      ['Subtotal', price(details.subtotal)],
      ['Shipping', details.shipping ? price(details.shipping) : 'Free'],
      ['Discount', details.discount ? price(details.discount) : null],
      ['Tax added', details.tax ? price(details.tax) : null],
      ['Total', price(order.total)],
    ]} />
    {openCustomer && details.customerId && <button type="button" className="btn btn--outline"
      onClick={() => openCustomer(details.customerId)}>View customer profile</button>}
  </div>
}

function AdminOrder({ order, openCustomer }) {
  const [expanded, setExpanded] = useState(false)
  const status = order.history ? (order.paid ? 'Paid · Test history' : 'Unpaid · Test history')
    : [order.paid ? 'Paid' : order.paymentCaptured ? 'Captured' : 'Unpaid',
      order.status !== 'paid' && orderStatuses[order.status],
      order.needsReview && order.status !== 'payment_review' && 'Payment review',
      order.paymentMode === 'test' && 'Test Mode'].filter(Boolean).join(' · ')
  const summary = <>
    <span className="staff-order-primary"><strong>{order.customerName || order.reference}</strong>
      {order.items?.length > 0 && <span>{orderProducts(order.items)}</span>}
      {order.placedAt && <small>Placed {orderDate.format(new Date(order.placedAt))}</small>}</span>
    <strong>{price(order.total)}</strong><span className="staff-status">{status}</span>
  </>
  return order.history ? <div className="staff-order-summary">{summary}</div>
    : <details className="staff-order" onToggle={event => setExpanded(event.currentTarget.open)}>
      <summary className="staff-order-summary">{summary}</summary>
      {expanded && <OrderDetails order={order} openCustomer={openCustomer} />}
    </details>
}

export function AdminOrders({ orders, openCustomer }) {
  return orders.length ? <div className="staff-order-list">{orders.map(order =>
    <AdminOrder key={order.reference} order={order} openCustomer={openCustomer} />)}</div> : <p>No orders yet.</p>
}

function CustomerProfile({ id, onBack }) {
  const [page, setPage] = useState(1)
  const state = useOrderData(`/api/admin/customers/${id}?page=${page}`)
  const { customer, orders } = state.data ?? {}
  return <>
    <button type="button" className="btn btn--outline" onClick={onBack}>Back to customers</button>
    {!customer ? <RecordStatus state={state} loading="Loading customer profile…" /> : <div className="staff-customer-profile">
      <h2>{customer.name}</h2>
      <RecordFields fields={[
        ['Email', customer.email],
        ['Email verification', customer.email && (customer.emailVerified ? 'Verified' : 'Unverified')],
        ['Phone', customer.phone],
        ['Phone verification', customer.phone && (customer.phoneVerified ? 'Verified' : 'Unverified')],
        ['Joined', orderDate.format(new Date(customer.joinedAt))],
        ['Account', customer.disabled ? 'Disabled' : 'Active'],
      ]} />
      <h3>Order history</h3>
      <AdminOrders orders={orders.items} />
      <HistoryPagination page={page} hasMore={orders.hasMore} setPage={setPage} />
    </div>}
  </>
}

function CustomerDirectory({ openCustomer }) {
  const [page, setPage] = useState(1)
  const state = useOrderData('/api/admin/customers?page=' + page)
  if (!state.data) return <RecordStatus state={state} loading="Loading customers…" />
  return <>
    {state.data.items.length ? <ul className="staff-customer-list">{state.data.items.map(customer => <li key={customer.id}>
      <button type="button" onClick={() => openCustomer(customer.id)}>
        <span><strong>{customer.name}</strong>{customer.email && <small>{customer.email}</small>}</span>
        <span>View profile</span>
      </button>
    </li>)}</ul> : <p>No customers on this page.</p>}
    <HistoryPagination page={page} hasMore={state.data.hasMore} setPage={setPage} />
  </>
}

export function AdminCustomers({ selected, openCustomer }) {
  return selected ? <CustomerProfile key={selected} id={selected} onBack={() => openCustomer(null)} />
    : <CustomerDirectory openCustomer={openCustomer} />
}
