import { useState } from 'react'
import { authRequest } from '../api/auth.js'
import { useCustomer } from '../CustomerSession.jsx'
import OrderHistory from '../components/OrderHistory.jsx'

export default function Account() {
  const { customer, setCustomer, error, retry, openAuth } = useCustomer()
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')

  async function signOut() {
    setSignOutError('')
    setSigningOut(true)
    try {
      await authRequest('logout', {})
      setCustomer(null)
    } catch (error) {
      setSignOutError(error.message)
    } finally {
      setSigningOut(false)
    }
  }

  return <main className="theme-light" id="main">
    <section className="page-header"><div className="container"><h1>Profile</h1></div></section>
    <div className="container account-page">
      {error ? <section>
        <p role="alert">{error}</p>
        <button className="btn btn--outline" onClick={retry}>Try again</button>
      </section> : customer === undefined ? <p role="status">Checking your session…</p>
        : customer ? <><section className="checkout-section customer-auth">
          <h2>{customer.name}</h2>
          <p>{customer.email}</p>
          {signOutError && <p role="alert">{signOutError}</p>}
          <button className="btn btn--outline" disabled={signingOut} onClick={signOut}>Sign out</button>
        </section><OrderHistory key={customer.id} /></> : <section className="checkout-section">
          <p>Sign in to view your profile.</p>
          <button className="btn btn--gold" type="button" aria-haspopup="dialog"
            onClick={event => openAuth({ trigger: event.currentTarget })}>Sign in</button>
        </section>}
    </div>
  </main>
}
