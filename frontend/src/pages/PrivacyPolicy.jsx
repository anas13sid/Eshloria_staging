import { STORE_SETTINGS } from '../catalog.js'
import { storeLinks } from '../store.jsx'

export default function PrivacyPolicy() {
  return (
    <main id="main" className="theme-light">
      <section className="page-header">
        <div className="container">
          <span className="eyebrow">Customer Policies</span>
          <h1>Privacy <em>Policy</em></h1>
          <p>What information we collect, why, and how we keep it safe.</p>
        </div>
      </section>
      <div className="container">
        <article className="policy">
          <nav className="policy-nav" aria-label="Customer policies">
            <a href="/shipping-policy">Shipping</a>
            <a href="/refund-policy">Returns &amp; Refunds</a>
            <a href="/privacy-policy" aria-current="page">Privacy</a>
            <a href="/terms">Terms &amp; Payment</a>
          </nav>
          <p className="policy-updated">Last updated: 21 November 2026</p>
          <p>This policy explains what personal information Eshloria Beauty &amp; Wellness ("we", "us") collects when you use eshloria.com, why we collect it and how we keep it safe. We handle your information in line with Indian law, including the Digital Personal Data Protection Act, 2023.</p>
          <h2>Information we collect</h2>
          <ul>
            <li><strong>Order details:</strong> your name, email address, mobile number, delivery address and pincode.</li>
            <li><strong>Account details:</strong> your name and email address when you create an account.</li>
            <li><strong>Payment details:</strong> only the UPI transaction ID you choose to share. We never see or store your UPI PIN, bank password or card details — payments happen inside your own UPI app.</li>
            <li><strong>Messages:</strong> anything you send us on WhatsApp, email or through the contact form.</li>
          </ul>
          <h2>How we use it</h2>
          <ul>
            <li>To confirm, pack and deliver your order.</li>
            <li>To contact you about your order, delivery, returns or refunds.</li>
            <li>To answer your questions and give customer support.</li>
            <li>To verify your email address and help prevent misuse of your account.</li>
          </ul>
          <p>We do not sell your personal information, and we do not send marketing messages unless you ask us to.</p>
          <h2>Who we share it with</h2>
          <ul>
            <li><strong>Courier partners</strong> — your name, phone and address, only to deliver your parcel.</li>
            <li><strong>Razorpay</strong> processes checkout payments.</li>
            <li><strong>WhatsApp (Meta)</strong> — support messages you choose to send.</li>
            <li>Government or legal authorities, only if the law requires it.</li>
          </ul>
          <h2>Cookies and storage on your device</h2>
          <p>Your shopping bag is saved in your own browser (local storage) so it is still there if you refresh the page. A session cookie keeps you signed in and lets you access guest orders in the browser you used to check out. We do not use advertising or tracking cookies. Our fonts are loaded from Google Fonts.</p>
          <h2>How long we keep it</h2>
          <p>We keep order details for as long as needed to deliver your order, handle returns and meet legal, tax and accounting requirements. After that, we delete them or keep them in a form that no longer identifies you.</p>
          <h2>Keeping your data safe</h2>
          <p>Our website uses a secure (HTTPS) connection. Only the people who need your details to fulfil your order can access them.</p>
          <h2>Your rights</h2>
          <p>You can ask us to show, correct or delete the personal information we hold about you, or withdraw your consent, at any time. Just contact us using the details below and we will respond as quickly as we can.</p>
          <h2>Children</h2>
          <p>Our website is meant for adults. If you are under 18, please shop with the help of a parent or guardian.</p>
          <h2>Changes to this policy</h2>
          <p>We may update this policy from time to time. The latest version will always be on this page, with the date it was last updated.</p>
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
