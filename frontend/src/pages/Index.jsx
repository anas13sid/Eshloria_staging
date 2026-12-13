import { useCatalog } from '../api/useCatalog.js'

import { ProductGrid } from './Shop.jsx'
import { price, useCart, useHeroTilt } from '../store.jsx'

export default function Index() {
  const { catalog } = useCatalog()
  const featuredProducts = [...catalog].sort((a,b) => Number(b.featured) - Number(a.featured))
  const hero = catalog.find(p => p.id === 1)
  const { add } = useCart()
  const heroStage = useHeroTilt()
  return (
    <main id="main">
      <section className="hero" aria-labelledby="hero-title">
        <div className="container hero-inner">
          <div className="hero-media">
            <div className="hero-stage" ref={heroStage}>
              <span className="hero-floor" aria-hidden="true"></span>
              <span className="hero-orbit hero-orbit--a" aria-hidden="true"><span className="orbit-dot"></span></span>
              <span className="hero-orbit hero-orbit--b" aria-hidden="true"><span className="orbit-dot"></span></span>
              <span className="orb orb--1" aria-hidden="true"></span>
              <span className="orb orb--2" aria-hidden="true"></span>
              <span className="orb orb--3" aria-hidden="true"></span>
              <span className="orb orb--4" aria-hidden="true"></span>
              <span className="orb orb--5" aria-hidden="true"></span>
              <img className="hero-product" src="/images/lumevia-cream.png"
                   alt="Eshloria LUMEVIA All-in-One Skin Perfecting Cream, SPF 50 PA+++, in a black tube with gold lettering, surrounded by a swirl of cream and golden drops"
                   width="720" height="802" fetchPriority="high" />
            </div>
          </div>
          <div className="hero-copy">
            <span className="eyebrow">New Launch · SPF 50 PA+++</span>
            <h1 id="hero-title"><span className="hero-brand">LUMEVIA<span className="sr-only">:</span></span> Your Complete Daily <em>Skin Perfector</em></h1>
            <p className="hero-tagline">Glow. Hydrate. Protect. All in One.</p>
            <p className="hero-lead">One lightweight cream with SPF 50 PA+++ sun protection, long-lasting hydration and six skin-loving actives — for a natural glow, every day.</p>
            {hero && <div className="hero-price"><strong>{price(hero.price)}</strong></div>}
            <p className="hero-price-note">60 ml · Inclusive of all taxes · Free shipping</p>
            <div className="hero-actions">
              <a className="btn btn--gold" href="/product?id=1">Shop Now</a>
              <button className="btn btn--outline" type="button" disabled={!hero?.inStock} onClick={() => add(hero)}>Add to Cart</button>
            </div>
          </div>
        </div>
      </section>
      <section className="trust-strip theme-light theme-champagne" aria-label="Why shop with us">
        <ul className="container trust-list">
          <li className="trust-item">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>
            <span>SPF 50 PA+++ Protection</span>
          </li>
          <li className="trust-item">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>
            <span>Dermatologically Tested</span>
          </li>
          <li className="trust-item">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></svg>
            <span>Free Shipping Across India</span>
          </li>
          <li className="trust-item">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/></svg>
            <span>Secure UPI Payments</span>
          </li>
        </ul>
      </section>
      <section className="section theme-light" aria-labelledby="featured-title">
        <div className="container">
          <div className="section-head reveal">
            <span className="eyebrow">Shop Eshloria</span>
            <h2 id="featured-title">Our <em>Products</em></h2>
            <p>Every Eshloria product, together in one place.</p>
            <div className="divider"><span></span></div>
          </div>
          <ProductGrid products={featuredProducts} />
          <p className="mt-7 text-center"><a className="link-underline" href="/shop">View all products →</a></p>
        </div>
      </section>
      <section className="section section--ink" aria-labelledby="ingredients-title">
        <div className="container">
          <div className="section-head reveal">
            <span className="eyebrow">Inside Every Tube</span>
            <h2 id="ingredients-title">Six actives. <em>One</em> luxurious cream.</h2>
            <p>A thoughtful blend chosen for brighter, more even-looking skin — with sun protection built in.</p>
          </div>
          <div className="ingredient-grid reveal">
            <div className="ingredient">
              <span className="ingredient__num">01</span>
              <h3>Niacinamide</h3>
              <p>Helps even out skin tone and smooth the look of pores.</p>
            </div>
            <div className="ingredient">
              <span className="ingredient__num">02</span>
              <h3>Alpha Arbutin</h3>
              <p>Helps reduce the appearance of dark spots and dullness.</p>
            </div>
            <div className="ingredient">
              <span className="ingredient__num">03</span>
              <h3>Vitamin C</h3>
              <p>Brightens and boosts a fresh, radiant look.</p>
            </div>
            <div className="ingredient">
              <span className="ingredient__num">04</span>
              <h3>Glutathione</h3>
              <p>Supports a clear, luminous-looking complexion.</p>
            </div>
            <div className="ingredient">
              <span className="ingredient__num">05</span>
              <h3>Vitamin E</h3>
              <p>Nourishes and helps protect the skin barrier.</p>
            </div>
            <div className="ingredient">
              <span className="ingredient__num">06</span>
              <h3>Grapeseed Oil</h3>
              <p>Lightweight hydration that keeps skin soft and supple.</p>
            </div>
          </div>
        </div>
      </section>
      <section className="section theme-light theme-cream" aria-labelledby="why-title">
        <div className="container">
          <div className="section-head reveal">
            <span className="eyebrow">Why Eshloria</span>
            <h2 id="why-title">Luxury you can <em>feel</em>, every day</h2>
            <div className="divider"><span></span></div>
          </div>
          <div className="feature-grid">
            <article className="feature reveal">
              <div className="feature__icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z"/></svg>
              </div>
              <h3>Glow + SPF in One</h3>
              <p>Skip the extra steps. Instant radiance and SPF 50 PA+++ sun protection in a single cream.</p>
            </article>
            <article className="feature reveal">
              <div className="feature__icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M7.5 15h9"/></svg>
              </div>
              <h3>Thoughtful Formula</h3>
              <p>Niacinamide, Alpha Arbutin, Vitamin C and more — chosen for brighter, even-looking skin.</p>
            </article>
            <article className="feature reveal">
              <div className="feature__icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>
              </div>
              <h3>Dermatologically Tested</h3>
              <p>Tested for skin safety, so you can wear it with confidence every single day.</p>
            </article>
            <article className="feature reveal">
              <div className="feature__icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M6 3h12l3 6-9 12L3 9z"/><path d="M3 9h18M9 3l3 18M15 3l-3 18"/></svg>
              </div>
              <h3>Luxury, Fairly Priced</h3>
              <p>See the current price and pack details in the shop.</p>
            </article>
          </div>
        </div>
      </section>
      <section className="section section--ink" aria-labelledby="ritual-title">
        <div className="container">
          <div className="section-head reveal">
            <span className="eyebrow">Your Daily Ritual</span>
            <h2 id="ritual-title">Three steps to <em>radiance</em></h2>
          </div>
          <ol className="steps">
            <li className="step reveal">
              <h3>Cleanse</h3>
              <p>Start with a fresh, clean face and pat it dry.</p>
            </li>
            <li className="step reveal">
              <h3>Dot &amp; Blend</h3>
              <p>Dot LUMEVIA on forehead, cheeks, nose and chin. Blend with gentle upward strokes.</p>
            </li>
            <li className="step reveal">
              <h3>Glow &amp; Go</h3>
              <p>Apply 15 minutes before stepping out. Reapply every 2–3 hours in the sun.</p>
            </li>
          </ol>
        </div>
      </section>
      <section className="section theme-light" aria-labelledby="cta-title">
        <div className="container">
          <div className="cta-band theme-dark reveal">
            <span className="orb orb--cta-1" aria-hidden="true"></span>
            <span className="orb orb--cta-2" aria-hidden="true"></span>
            <span className="eyebrow">Launch Offer</span>
            <h2 id="cta-title">Ready to <em>glow</em>?</h2>
            <p>Make LUMEVIA part of your everyday routine — with free shipping on every launch order.</p>
            <a className="btn btn--gold" href="/product?id=1">Shop LUMEVIA</a>
          </div>
        </div>
      </section>
      </main>
  )
}
