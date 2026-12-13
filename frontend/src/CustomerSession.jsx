import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from 'react'
import { useCustomerSession } from './api/auth.js'
import CustomerAuth from './components/CustomerAuth.jsx'

const CustomerContext = createContext(null)

export function useCustomer() {
  return useContext(CustomerContext)
}

function AuthDialog({ checkout, onDismiss, onAuthenticated }) {
  const dialog = useRef(null)

  useLayoutEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => { element.close() }
  }, [])

  return <dialog ref={dialog} className="auth-dialog theme-light" aria-labelledby="auth-dialog-heading"
    onCancel={event => {
      event.preventDefault()
      onDismiss()
    }}>
    <button className="auth-dialog-close" type="button" aria-label="Close sign-in" onClick={onDismiss}>×</button>
    <CustomerAuth checkout={checkout} onAuthenticated={onAuthenticated} />
  </dialog>
}

export function CustomerSessionProvider({ children, routeKey }) {
  const session = useCustomerSession()
  const [dialog, setDialog] = useState(null)
  const opener = useRef(null)

  const openAuth = useCallback(({ checkout = false, trigger } = {}) => {
    opener.current = trigger ?? null
    setDialog({ checkout, routeKey })
  }, [routeKey])

  useLayoutEffect(() => {
    setDialog(current => current?.routeKey === routeKey ? current : null)
  }, [routeKey])

  function closeAuth(authenticated = false) {
    const trigger = opener.current
    const checkout = dialog.checkout
    setDialog(current => current === dialog ? null : current)
    requestAnimationFrame(() => {
      if (document.querySelector('.auth-dialog[open]')) return
      const destination = authenticated
        ? document.getElementById(checkout ? 'delivery-heading' : 'header-profile')
        : null
      const fallback = checkout
        ? document.getElementById('checkout-sign-in') ?? document.getElementById('checkout-back-to-bag')
        : document.getElementById('header-sign-in')
      const target = destination ?? (trigger?.isConnected ? trigger : fallback)
      target?.focus()
    })
  }

  return <CustomerContext.Provider value={{ ...session, openAuth }}>
    {children}
    {dialog && dialog.routeKey === routeKey && <AuthDialog checkout={dialog.checkout} onDismiss={() => closeAuth()}
      onAuthenticated={customer => {
        session.setCustomer(customer)
        closeAuth(true)
      }} />}
  </CustomerContext.Provider>
}
