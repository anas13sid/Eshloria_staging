import { STORE_SETTINGS } from '../catalog.js'
import { storeLinks } from '../store.jsx'

export default function RefundPolicy() {
  return (
    <main id="main" className="theme-light">
      <section className="page-header">
        <div className="container">
          <span className="eyebrow">Customer Policies</span>
          <h1>Returns &amp; <em>Refunds</em></h1>
          <p>Simple, fair rules for returns, replacements, cancellations and refunds.</p>
        </div>
      </section>
      <div className="container">
        <article className="policy">
          <nav className="policy-nav" aria-label="Customer policies">
            <a href="/shipping-policy">Shipping</a>
            <a href="/refund-policy" aria-current="page">Returns &amp; Refunds</a>
            <a href="/privacy-policy">Privacy</a>
            <a href="/terms">Terms &amp; Payment</a>
          </nav>
          <p className="policy-updated">Last updated: 21 November 2026</p>
          <p>We want you to love every Eshloria product. Because skincare is a personal-care item, we follow these rules to keep every product safe and hygienic for every customer.</p>
          <h2>Damaged, defective or wrong item</h2>
          <ul>
            <li>Tell us on WhatsApp within <strong>48 hours</strong> of delivery.</li>
            <li>Send a clear photo of the product and the packaging (an unboxing video helps, if you have one).</li>
            <li>Once we check it, we will send you a <strong>free replacement</strong> or give you a <strong>full refund</strong> — your choice.</li>
          </ul>
          <h2>Returning an unopened product</h2>
          <ul>
            <li>You can request a return within <strong>7 days</strong> of delivery.</li>
            <li>The product must be <strong>unused, unopened and sealed</strong>, in its original box.</li>
            <li>For change-of-mind returns, the return shipping cost is paid by the customer.</li>
            <li>We refund the product price once the parcel reaches us and passes a quick check.</li>
          </ul>
          <h2>What we can't accept back</h2>
          <ul>
            <li>Products that have been opened or used, unless they arrived damaged or defective.</li>
            <li>Products without their original packaging.</li>
            <li>Requests made after the time limits above.</li>
          </ul>
          <h2>Skin reactions</h2>
          <p>Everyone's skin is different. We recommend a small patch test on your inner arm 24 hours before first use. If you notice irritation, stop using the product and contact us — we are happy to help and will look at each case personally.</p>
          <h2>Cancelling an order</h2>
          <ul>
            <li><strong>Before dispatch:</strong> message us on WhatsApp and we will cancel and refund you in full.</li>
            <li><strong>After dispatch:</strong> the order can't be cancelled, but you can return it as an unopened product (see above).</li>
          </ul>
          <h2>How refunds are paid</h2>
          <p>Refunds are sent to the same UPI account you paid from, within <strong>5–7 business days</strong> of approval. We will confirm on WhatsApp when the refund is sent. Depending on your bank, it may take a little longer to show in your account.</p>
          <h2>How to request a return or refund</h2>
          <p>Message us on WhatsApp with your name, order details and photos (if the item is damaged). We reply within one business day.</p>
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
