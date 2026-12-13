import { STORE_SETTINGS } from '../catalog.js'
import { storeLinks } from '../store.jsx'

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand">
            <a href="/" className="logo" aria-label="Eshloria Beauty &amp; Wellness — home">
              <img className="logo-mark" src="/images/eshloria-logo.png" alt="" width="44" height="44" />
              <span className="logo-text">
                <span className="logo-name">Eshloria</span>
                <span className="logo-sub">Beauty &amp; Wellness</span>
              </span>
            </a>
            <p>Premium skincare, thoughtfully made for the modern Indian woman.</p>
          </div>
          <div className="footer-col">
            <h3>Shop</h3>
            <ul>
              <li><a href="/shop">All Products</a></li>
              <li><a href="/product?id=1">LUMEVIA Cream</a></li>
              <li><a href="/cart">Your Bag</a></li>
            </ul>
          </div>
          <div className="footer-col">
            <h3>Help</h3>
            <ul>
              <li><a href="/about">Our Story</a></li>
              <li><a href="/contact">Contact Us</a></li>
              <li><a href={storeLinks.phone}>{STORE_SETTINGS.phoneDisplay}</a></li>
              <li><a href={storeLinks.email}>{STORE_SETTINGS.email}</a></li>
            </ul>
          </div>
          <div className="footer-col">
            <h3>Policies</h3>
            <ul>
              <li><a href="/shipping-policy">Shipping Policy</a></li>
              <li><a href="/refund-policy">Returns &amp; Refunds</a></li>
              <li><a href="/privacy-policy">Privacy Policy</a></li>
              <li><a href="/terms">Terms &amp; Payment</a></li>
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Eshloria Beauty &amp; Wellness. All rights reserved.</span>
          <a href="/admin">Admin</a>
          <span>Made with love in India</span>
        </div>
      </div>
      </footer>
  )
}
