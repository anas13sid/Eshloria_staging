import ProductDraft from './ProductDraft.jsx'
import { useEffect, useState } from 'react'
import { price } from '../store.jsx'

const statuses = { pending: 'Pending', paid: 'Paid', expired: 'Expired', cancelled: 'Cancelled', payment_review: 'Payment review' }
const sections = ['Overview','Catalog','Inventory','Orders','Users','Offers','Coupons']
function AdminShell({ children, onLogout, busy }) {
  return <div className="staff-shell">
    <header className="staff-bar"><div className="staff-bar-inner">
      <a href="/" className="staff-brand"><img src="/images/eshloria-logo.png" alt="" />Eshloria</a>
      <span className="staff-area">Administration</span>
      <div className="staff-actions"><a href="/">View store</a>
        {onLogout && <button type="button" onClick={onLogout} disabled={busy}>Sign out</button>}
      </div>
    </div></header>
    {children}
  </div>
}

export default function Admin() {
  const [panel,setPanel] = useState(null)
  const [loading,setLoading] = useState(true)
  const [busy,setBusy] = useState(false)
  const [adding,setAdding] = useState(false)
  const [section,setSection] = useState('Overview')
  const [search,setSearch] = useState('')
  const [message,setMessage] = useState('')
  async function request(action, data) {
    const response = await fetch('/api/admin/'+action, data ? {
      method:'POST', headers:{'Content-Type':'application/json','X-Staff-Request':'1'}, body:JSON.stringify(data)
    } : {cache:'no-store'})
    if (response.status === 401) {
      setPanel(null)
      setSection('Overview'); setAdding(false)
      if (action === 'panel') return null
    }
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Request failed.')
    return result
  }
  useEffect(() => {
    let active = true
    request('panel').then(result => { if (active) setPanel(result) })
      .catch(() => { if (active) setMessage('Could not reach the admin server.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  async function submit(action,data) {
    setBusy(true)
    setMessage('')
    try {
      await request(action,data)
      if (action === 'logout') { setPanel(null); setSection('Overview'); setAdding(false); setSearch('') }
      else setPanel(await request('panel'))
      if (!['login','logout'].includes(action)) setMessage('Changes saved.')
    } catch (error) { setMessage(error.message) }
    finally { setBusy(false) }
  }
  function form(event) {
    event.preventDefault()
    return Object.fromEntries(new FormData(event.currentTarget))
  }
  if (loading) return <AdminShell><main className="staff-content" role="status">Checking staff access…</main></AdminShell>
  if (!panel) return <AdminShell><main className="staff-content"><div className="admin-login summary-card">
    <h1>Admin sign in</h1><form className="form-grid" onSubmit={e=>submit('login',form(e))}>
      <label className="field">Email<input type="email" name="email" autoComplete="username" required /></label>
      <label className="field">Password<input type="password" name="password" autoComplete="current-password" required /></label>
      <button className="btn btn--gold" disabled={busy}>Sign in</button>
    </form><p role="alert">{message}</p></div></main></AdminShell>

  const kind = section === 'Offers' ? 'Offer' : 'Coupon'
  return <AdminShell busy={busy} onLogout={()=>submit('logout',{})}><main className="staff-content">
    <div className="admin-layout"><nav aria-label="Admin sections">{sections.map(name=>
      <button key={name} aria-current={section===name?'page':undefined} onClick={()=>{setAdding(false);setSection(name);setMessage('')}}>{name}</button>)}</nav>
    <section className="summary-card" key={section}><h1>{section}</h1>
      {section==='Overview' && <dl className="staff-metrics">{[['Products',panel.products.length],['Sold out',panel.products.filter(p=>!p.inStock).length],['Paid orders',panel.orders.filter(o=>o.paid).length]].map(([label,value])=><div className="summary-row" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      {section==='Catalog' && (adding ? <ProductDraft onClose={()=>setAdding(false)} /> : <div className="staff-catalog-tools"><label className="field">Search products<input type="search" value={search} onChange={e=>setSearch(e.target.value)} /></label><button className="btn" onClick={()=>setAdding(true)}>Add product</button></div>)}
      {!adding && ['Catalog','Inventory'].includes(section) && panel.products.filter(p=>section==='Inventory'||p.name.toLowerCase().includes(search.toLowerCase())).map(p=>
        <form key={p.skuId} className="admin-row" onSubmit={e=>{
          const fields=form(e)
          if(section==='Catalog') submit('price',{skuId:p.skuId,pricePaise:Math.round(Number(fields.price)*100)})
          else submit('inventory',{skuId:p.skuId,inStock:fields.stock==='yes',quantity:Number(fields.quantity)})
        }}><div className="staff-product"><img src={p.image} alt="" /><div><strong>{p.name}</strong><p>{p.size} · {price(p.price)}</p></div></div>
          {section==='Catalog' ? <label className="field">Selling price (₹)<input name="price" type="number" min="1" max={p.mrp || undefined} step=".01" defaultValue={p.price} required /></label>
          : <div className="inventory-fields">
            <label className="field">Quantity on hand
              <input name="quantity" type="number" min={p.reserved} step="1" required defaultValue={p.onHand} />
            </label>
            <label className="field">Availability
              <select name="stock" defaultValue={p.availableForSale ? 'yes' : 'no'}>
                <option value="yes">Sell when in stock</option>
                <option value="no">Sold out</option>
              </select>
            </label>
            <small>{p.quantity} available · {p.reserved} reserved</small>
          </div>}
          <button className="btn btn--outline" disabled={busy}>Save</button>
        </form>)}
      {section==='Users' && <p>Customer accounts will appear here once the user directory is connected.</p>}
      {section==='Orders' && (panel.orders.length ? panel.orders.map(o=><div className="summary-row staff-order" key={o.reference}><span>{o.reference}</span><strong>{price(o.total)}</strong><span className="staff-status">{o.history ? (o.paid ? 'Paid · Test history' : 'Unpaid · Test history') : statuses[o.status]}{o.paymentMode === 'test' ? ' · Test Mode' : ''}{o.needsReview && o.status !== 'payment_review' ? ' · Payment review' : ''}</span></div>) : <p>No orders yet.</p>)}
      {['Offers','Coupons'].includes(section) && <>
        <p>Drafts are saved for review. Checkout discounts are not active yet.</p>
        <form className="admin-row" onSubmit={e=>{const v=form(e);submit('promotions',{kind,name:v.name,percent:Number(v.percent)})}}>
          <label className="field">{kind==='Coupon'?'Coupon code':'Offer name'}<input name="name" maxLength={80} required /></label>
          <label className="field">Discount (%)<input name="percent" type="number" min="1" max="100" required /></label>
          <button className="btn btn--outline" disabled={busy}>Save draft</button></form>
        {panel.promotions.filter(p=>p.kind===kind).map((p,i)=><div className="summary-row" key={i}><span>{p.name}</span><strong>{p.percent}% · Draft</strong></div>)}
      </>}
      <p role="status">{message}</p>
    </section></div></main></AdminShell>
}
