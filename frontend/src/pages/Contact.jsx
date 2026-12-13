import { ContactForm } from './Checkout.jsx'
import { STORE_SETTINGS } from '../catalog.js'
import { storeLinks } from '../store.jsx'

export default function Contact() {
  return (
    <main id="main" className="theme-light">
      <section className="page-header">
        <div className="container">
          <span className="eyebrow">Get in Touch</span>
          <h1>We'd love to <em>hear</em> from you</h1>
          <p>Questions about LUMEVIA, your order, or your skin? Reach out — we usually reply within a few hours.</p>
        </div>
      </section>
      <section className="section pt-[48px]!">
        <div className="container contact-layout">
          <div className="contact-cards">
            <a className="contact-card reveal" href={storeLinks.whatsapp} target="_blank" rel="noopener">
              <span className="contact-card__icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z"/></svg>
              </span>
              <span>
                <span className="contact-card__label">WhatsApp</span>
                <span className="contact-card__value">Chat with us instantly</span>
              </span>
            </a>
            <a className="contact-card reveal" href={storeLinks.email}>
              <span className="contact-card__icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>
              </span>
              <span>
                <span className="contact-card__label">Email</span>
                <span className="contact-card__value"> {STORE_SETTINGS.email}</span>
              </span>
            </a>
            <a className="contact-card reveal" href={storeLinks.phone}>
              <span className="contact-card__icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>
              </span>
              <span>
                <span className="contact-card__label">Phone</span>
                <span className="contact-card__value"> {STORE_SETTINGS.phoneDisplay}</span>
              </span>
            </a>
            <div className="contact-card reveal">
              <span className="contact-card__icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
              </span>
              <span>
                <span className="contact-card__label">Hours</span>
                <span className="contact-card__value">Mon – Sat, 10am – 7pm</span>
              </span>
            </div>
          </div>
          <div className="contact-form-card reveal">
            <h2>Send a <em>message</em></h2>
            <p className="muted">Fill this in and we'll open WhatsApp with your message ready to send.</p>
            <ContactForm />
          </div>
        </div>
      </section>
      </main>
  )
}
