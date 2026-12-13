import { STORE_SETTINGS } from '../catalog.js'
import { storeLinks } from '../store.jsx'

export default function ShippingPolicy() {
  return (
    <main id="main" className="theme-light">
      <section className="page-header">
        <div className="container">
          <span className="eyebrow">Customer Policies</span>
          <h1>Shipping <em>Policy</em></h1>
          <p>How and when your Eshloria order reaches you.</p>
        </div>
      </section>
      <div className="container">
        <article className="policy">
          <nav className="policy-nav" aria-label="Customer policies">
            <a href="/shipping-policy" aria-current="page">Shipping</a>
            <a href="/refund-policy">Returns &amp; Refunds</a>
            <a href="/privacy-policy">Privacy</a>
            <a href="/terms">Terms &amp; Payment</a>
          </nav>
          <p className="policy-updated">Last updated: 21 November 2026</p>
          <h2>Where we deliver</h2>
          <p>We deliver across India through trusted courier partners. If your pincode is not serviceable, we will let you know on WhatsApp before you pay, or refund you in full if you have already paid.</p>
          <h2>Shipping charges</h2>
          <p>Shipping is <strong>free</strong> on all orders during our launch offer. If this changes, any delivery charge will be shown clearly in your cart before you place the order.</p>
          <h2>Dispatch and delivery time</h2>
          <ul>
            <li>Orders are dispatched within <strong>1–2 business days</strong> after your payment is confirmed.</li>
            <li>Delivery usually takes <strong>3–7 business days</strong> after dispatch, depending on your location. Metro cities are often faster; remote areas can take a little longer.</li>
            <li>Business days are Monday to Saturday, excluding public holidays.</li>
          </ul>
          <h2>Order tracking</h2>
          <p>Once your order is shipped, we send the courier name and tracking number to you on WhatsApp so you can follow your parcel.</p>
          <h2>Address and contact details</h2>
          <p>Please make sure your name, mobile number, full address and pincode are correct. If a parcel comes back to us because of an incorrect address or because the delivery was refused, we can re-ship it once the correct details are confirmed; extra shipping charges may apply.</p>
          <h2>Changes before dispatch</h2>
          <p>Need to change your address or order? Message us on WhatsApp as soon as possible. We can make changes until the order is dispatched.</p>
          <h2>Delays</h2>
          <p>Delivery times are estimates. Occasionally courier delays, weather, strikes or other events outside our control can slow things down. If your order is late, contact us and we will follow up with the courier for you.</p>
          <h2>Damaged parcel</h2>
          <p>If the outer package looks damaged or tampered with when it arrives, please take a photo and tell us within <strong>48 hours</strong> of delivery. See our <a href="/refund-policy">Returns &amp; Refunds Policy</a> for what happens next.</p>
          <div className="policy-contact">
            <h2>Contact us</h2>
            <p><strong>Eshloria Beauty &amp; Wellness</strong><br />
            Customer care (call / WhatsApp): <a href={storeLinks.phone}>{STORE_SETTINGS.phoneDisplay}</a><br />
            Email: <a href={storeLinks.email}>{STORE_SETTINGS.email}</a><br />
            Hours: Monday to Saturday, 10 am – 7 pm</p>
            <a className="btn btn--whatsapp" href={storeLinks.whatsapp} target="_blank" rel="noopener">Chat on WhatsApp</a>
          </div>
        </article>
      </div>
      </main>
  )
}
