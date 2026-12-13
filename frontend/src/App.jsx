import Admin from './pages/Admin.jsx'
import BagIcon from './components/BagIcon.jsx'
import { useEffect, useRef, useState } from 'react'
import { STORE_SETTINGS } from './catalog.js'
import { CartProvider, useCart } from './store.jsx'
import { CustomerSessionProvider, useCustomer } from './CustomerSession.jsx'
import Footer from './components/Footer.jsx'
import Home from './pages/Index.jsx'
import About from './pages/About.jsx'
import Account from './pages/Account.jsx'
import Contact from './pages/Contact.jsx'
import PrivacyPolicy from './pages/PrivacyPolicy.jsx'
import RefundPolicy from './pages/RefundPolicy.jsx'
import ShippingPolicy from './pages/ShippingPolicy.jsx'
import Terms from './pages/Terms.jsx'
import OrderConfirmation from './pages/OrderConfirmation.jsx'
import { ProductPage, ShopPage } from './pages/Shop.jsx'
import { CartPage, CheckoutPage } from './pages/Cart.jsx'

const pages = {
  home: Home,
  shop: ShopPage,
  product: ProductPage,
  cart: CartPage,
  checkout: CheckoutPage,
  'thank-you': OrderConfirmation,
  about: About,
  account: Account,
  contact: Contact,
  'privacy-policy': PrivacyPolicy,
  'refund-policy': RefundPolicy,
  'shipping-policy': ShippingPolicy,
  terms: Terms,
}

export const isStorefrontPage = page => Object.hasOwn(pages, page)

const nav = [
  ['home', '/', 'Home'],
  ['shop', '/shop', 'Products'],
  ['about', '/about', 'Our Story'],
  ['contact', '/contact', 'Contact'],
]

function Header({ page }) {
  const { count } = useCart()
  const { customer, openAuth } = useCustomer()
  const [open, setOpen] = useState(false)
  const menuButton = useRef(null)
  const header = useRef(null)

  useEffect(() => { setOpen(false) }, [page])

  useEffect(() => {
    if (!open) return
    function closeOnEscape(event) {
      if (event.key !== 'Escape') return
      setOpen(false)
      menuButton.current.focus()
    }
    function closeOutside(event) {
      if (!header.current.contains(event.target)) setOpen(false)
    }
    const desktop = window.matchMedia('(min-width: 900px)')
    function closeOnDesktop(event) {
      if (event.matches) setOpen(false)
    }
    const node = header.current
    node.style.setProperty('--nav-top', `${node.getBoundingClientRect().bottom}px`)
    document.body.classList.add('menu-open')
    desktop.addEventListener('change', closeOnDesktop)
    document.addEventListener('keydown', closeOnEscape)
    document.addEventListener('pointerdown', closeOutside)
    return () => {
      document.body.classList.remove('menu-open')
      desktop.removeEventListener('change', closeOnDesktop)
      document.removeEventListener('keydown', closeOnEscape)
      document.removeEventListener('pointerdown', closeOutside)
    }
  }, [open])

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      {STORE_SETTINGS.offerBanner && <div className="offer-bar">{STORE_SETTINGS.offerBanner}</div>}
      <header className="site-header" ref={header}>
        <div className="container header-inner">
          <button ref={menuButton} className={`menu-toggle ${open ? 'is-open' : ''}`} type="button"
            aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="site-nav"
            onClick={() => setOpen(!open)}><span /><span /><span /></button>
          <a className="logo" href="/" onClick={() => setOpen(false)} aria-label="Eshloria Beauty & Wellness — home">
            <img className="logo-mark" src="/images/eshloria-logo.png" alt="" width="44" height="44" />
            <span className="logo-text"><span className="logo-name">Eshloria</span><span className="logo-sub">Beauty &amp; Wellness</span></span>
          </a>
          <nav id="site-nav" className={`site-nav ${open ? 'is-open' : ''}`} aria-label="Main menu">
            <ul>{nav.map(([key, href, label]) => (
              <li key={key}><a href={href} aria-current={page === key || (page === 'product' && key === 'shop') ? 'page' : undefined}
                onClick={() => setOpen(false)}>{label}</a></li>
            ))}</ul>
          </nav>
          <div className="header-actions">
            {customer
              ? <a className="header-account" id="header-profile" href="/account" onClick={() => setOpen(false)}
                  aria-current={page === 'account' ? 'page' : undefined}>Profile</a>
              : <button className="header-account" id="header-sign-in" type="button" aria-haspopup="dialog"
                  onClick={event => {
                    setOpen(false)
                    openAuth({ trigger: event.currentTarget })
                  }}>Sign in</button>}
            <a className="cart-link" href="/cart" onClick={() => setOpen(false)} aria-label={`Cart, ${count} ${count === 1 ? 'item' : 'items'}`}>
              <BagIcon /><span className={count ? 'cart-count has-items' : 'cart-count'} aria-hidden="true" hidden={!count}>{count}</span>
            </a>
          </div>
        </div>
      </header>
    </>
  )
}

export default function App({ page, productId, orderId, routeKey }) {
  if (page === 'admin') return <Admin />
  const Page = isStorefrontPage(page) ? pages[page] : Home
  return (
    <CartProvider>
      <CustomerSessionProvider routeKey={routeKey}>
        <Header page={page} />
        <Page productId={productId} orderId={orderId} />
        <Footer />
      </CustomerSessionProvider>
    </CartProvider>
  )
}
