
export default function About() {
  return (
    <main id="main" className="theme-light">
      <section className="page-header">
        <div className="container">
          <span className="eyebrow">About Us</span>
          <h1>Our <em>Story</em></h1>
          <p>Luxury skincare that feels indulgent, works beautifully, and stays within reach.</p>
        </div>
      </section>
      <section className="section">
        <div className="container about-split">
          <div className="about-image reveal">
            <img src="/images/lumevia-box-front.jpg"
                 alt="LUMEVIA by Eshloria in its black and gold box on a white marble stand with ferns and white flowers"
                 width="896" height="1195" loading="lazy" />
          </div>
          <div className="about-copy reveal">
            <span className="eyebrow">Why Eshloria</span>
            <h2>Beauty that <em>shines</em> from within</h2>
            <p className="lead">"We believe every woman deserves skincare that feels like a little luxury — without the luxury price tag."</p>
            <p>Eshloria Beauty &amp; Wellness was born from a simple idea: premium skincare shouldn't be complicated or out of reach. Busy mornings, college days, long hours at work — modern Indian women need products that do more, in fewer steps.</p>
            <p>That's why we created LUMEVIA, our first launch: an all-in-one cream that brings together sun protection and carefully chosen actives in one elegant tube. It's the kind of product we always wanted for ourselves.</p>
            <p>Every Eshloria product is designed to look beautiful on your shelf, feel wonderful on your skin, and fit easily into your everyday routine.</p>
            <p className="signature">— Team Eshloria</p>
          </div>
        </div>
      </section>
      <section className="section section--ink theme-dark" aria-labelledby="values-title">
        <div className="container">
          <div className="section-head reveal">
            <span className="eyebrow">What We Stand For</span>
            <h2 id="values-title">Our <em>Promise</em></h2>
            <div className="divider"><span></span></div>
          </div>
          <div className="values-grid">
            <article className="feature reveal">
              <div className="feature__icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M7.5 15h9"/></svg>
              </div>
              <h3>Thoughtful Formulas</h3>
              <p>Every ingredient earns its place. We choose actives for what they do for your skin.</p>
            </article>
            <article className="feature reveal">
              <div className="feature__icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>
              </div>
              <h3>Tested &amp; Trusted</h3>
              <p>Our products are dermatologically tested, so you can use them with confidence.</p>
            </article>
            <article className="feature reveal">
              <div className="feature__icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M20.8 5.6a5 5 0 0 0-7.1 0L12 7.3l-1.7-1.7a5 5 0 0 0-7.1 7.1L12 21.5l8.8-8.8a5 5 0 0 0 0-7.1z"/></svg>
              </div>
              <h3>Made for You</h3>
              <p>Created for Indian skin, Indian weather and real everyday routines.</p>
            </article>
          </div>
        </div>
      </section>
      <section className="section">
        <div className="container">
          <div className="cta-band theme-dark reveal">
            <span className="eyebrow">Our First Launch</span>
            <h2>Meet <em>LUMEVIA</em></h2>
            <p>The all-in-one skin perfecting cream with SPF 50 PA+++ — for instant glow and everyday protection.</p>
            <a className="btn btn--gold" href="/product?id=1">Discover LUMEVIA</a>
          </div>
        </div>
      </section>
      </main>
  )
}
