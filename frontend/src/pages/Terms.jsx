import { STORE_SETTINGS } from '../catalog.js'
import { storeLinks } from '../store.jsx'

export default function Terms() {
  return (
    <main id="main" className="theme-light">
      <section className="page-header">
        <div className="container">
          <span className="eyebrow">Customer Policies</span>
          <h1>Terms &amp; <em>Payment</em></h1>
          <p>The terms for using our website, placing orders and paying with UPI.</p>
        </div>
      </section>
      <div className="container">
        <article className="policy">
          <nav className="policy-nav" aria-label="Customer policies">
            <a href="/shipping-policy">Shipping</a>
            <a href="/refund-policy">Returns &amp; Refunds</a>
            <a href="/privacy-policy">Privacy</a>
            <a href="/terms" aria-current="page">Terms &amp; Payment</a>
          </nav>
          <p className="policy-updated">Last updated: 21 November 2026</p>
          <p>Welcome to eshloria.com, run by Eshloria Beauty &amp; Wellness. By using this website or placing an order, you agree to these terms. Please read them along with our <a href="/shipping-policy">Shipping</a>, <a href="/refund-policy">Returns &amp; Refunds</a> and <a href="/privacy-policy">Privacy</a> policies.</p>
          <h2>Products and prices</h2>
          <ul>
            <li>All prices are in Indian Rupees (₹) and include all taxes. The MRP printed on the pack is shown on the website; any discount is shown clearly as a crossed-out MRP.</li>
            <li>Prices and offers can change without notice, but the price shown when you place your order is the price you pay.</li>
            <li>We try to show product colours and details accurately; small differences on your screen are possible.</li>
            <li>If a product is shown at a wrong price by mistake, we will contact you before processing the order.</li>
          </ul>
          <h2>Placing an order</h2>
          <ul>
            <li>You can check out as a guest or sign in to your account. Enter an email address for your confirmation and a mobile number where the courier can reach you.</li>
            <li>Checkout opens Razorpay. Payment confirmation follows verification by our server.</li>
            <li>We may decline or cancel an order (for example, if a product is out of stock or details look incorrect). If you have already paid, we refund you in full.</li>
          </ul>
          <h2>Payment terms</h2>
          <ul>
            <li>We accept payment through <strong>UPI</strong> (Google Pay, PhonePe, Paytm, BHIM and other UPI apps).</li>
            <li>Choose an available payment method in Razorpay Checkout.</li>
            <li>Orders are dispatched after the payment is received and confirmed.</li>
            <li>Cash on delivery is not available at the moment.</li>
            <li><strong>We will never ask for your UPI PIN, OTP, card number or bank password.</strong> If anyone asks for these claiming to be Eshloria, do not share them and please report it to us.</li>
          </ul>
          <h2>Using our products</h2>
          <p>Our products are cosmetics for external use only. Please read the label, follow the directions and do a patch test before first use. They are not meant to diagnose, treat or cure any medical condition. If you have a skin condition, please speak to a doctor or dermatologist before use.</p>
          <h2>Website content</h2>
          <p>All text, photos, logos and designs on this website belong to Eshloria Beauty &amp; Wellness. Please don't copy or reuse them without our written permission.</p>
          <h2>Limitation of liability</h2>
          <p>To the extent allowed by law, our responsibility for any order is limited to the amount you paid for that order.</p>
          <h2>Governing law</h2>
          <p>These terms are governed by the laws of India.</p>
          <h2>Grievance redressal</h2>
          <p>If you have a complaint, please contact our customer care team using the details below. We acknowledge every complaint within 48 hours and aim to resolve it within one month, in line with the Consumer Protection (E-Commerce) Rules, 2020.</p>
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
