import { useCatalog } from '../api/useCatalog.js'
import { useEffect, useRef, useState } from 'react'
import { PRODUCTS, STORE_SETTINGS } from '../catalog.js'
import ProductShareButton from '../components/ProductShareButton.jsx'
import { useStorefrontNavigate } from '../navigation.jsx'
import { discounted, MAX_QTY, price, productUrl, useCart, whatsappUrl } from '../store.jsx'

export function Quantity({ value, onChange, label = 'Quantity', disabled }) {
  return (
    <div className="qty" role="group" aria-label={label}>
      <button type="button" aria-label="Decrease quantity" disabled={disabled || value <= 1} onClick={() => onChange(value - 1)}>−</button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label="Increase quantity" disabled={disabled || value >= MAX_QTY} onClick={() => onChange(value + 1)}>+</button>
    </div>
  )
}

function Price({ product, showSize }) {
  return (
    <>
      <span className="price__now">{price(product.price)}</span>
      {discounted(product) && <>
        <s className="price__was"><span className="sr-only">MRP </span>{price(product.mrp)}</s>
        <span className="save-tag">Save {price(product.mrp - product.price)}</span>
      </>}
      {showSize && <span className="price__size">{product.size}</span>}
    </>
  )
}

function ProductCard({ product }) {
  const { add } = useCart()
  const href = productUrl(product.id)
  return (
    <article className="product-card">
      {product.inStock ? product.badge && <span className="badge">{product.badge}</span> : <span className="badge badge--muted">Out of stock</span>}
      <a className="product-card__media" href={href} tabIndex={-1} aria-hidden="true">
        <img src={product.image} alt={product.imageAlt} loading="lazy" width="720" height="802" />
      </a>
      <div className="product-card__body">
        <div className="product-heading-tools">
          <span className="product-card__category">{product.category}</span>
          <ProductShareButton product={product} />
        </div>
        <h3 className="product-card__title"><a href={href}>{product.name}</a></h3>
        <p className="product-card__tagline">{product.tagline}</p>
        <div className="product-card__footer">
          <div className="price"><Price product={product} showSize /></div>
          <button className="icon-btn" type="button" disabled={!product.inStock}
            aria-label={`Add ${product.name} to cart`} onClick={() => add(product)}>+</button>
        </div>
      </div>
    </article>
  )
}

export function ProductGrid({ products, catalogSize = PRODUCTS.length }) {
  const soon = STORE_SETTINGS.showLaunchingSoon ? Math.max(0, 3 - catalogSize) : 0
  return (
    <div className={`product-grid ${products.length + soon < 3 ? 'product-grid--center' : ''}`}>
      {products.length ? products.map(product => <ProductCard key={product.id} product={product} />)
        : <p className="empty-state">No products in this category yet.</p>}
      {Array.from({ length: soon }, (_, index) => (
        <article className="product-card product-card--soon" key={index}>
          <span className="badge">Next Launch</span>
          <div className="product-card__media soon-media" aria-hidden="true">
            <img src="/images/eshloria-logo.png" alt="" width="120" height="120" loading="lazy" />
          </div>
          <div className="product-card__body">
            <span className="product-card__category">Coming to Eshloria</span>
            <h3 className="product-card__title">Launching Soon</h3>
            <p className="product-card__tagline">A new Eshloria essential is on its way. Stay tuned!</p>
            <div className="product-card__footer">
              <span className="soon-note">Price revealed at launch</span>
              <a className="text-btn" target="_blank" rel="noopener" href={whatsappUrl('Hi Eshloria! Please let me know when your next product launches. ✨')}>Notify me</a>
            </div>
          </div>
        </article>
      ))}
    </div>
  )
}

const sorts = {
  featured: (a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)),
  'price-low': (a, b) => a.price - b.price,
  'price-high': (a, b) => b.price - a.price,
  name: (a, b) => a.name.localeCompare(b.name),
}

export const featuredProducts = [...PRODUCTS].sort(sorts.featured)

export function ShopPage() {
  const [category, setCategory] = useState('')
  const [sort, setSort] = useState('featured')
  const { catalog, status, retry } = useCatalog()
  const categories = [...new Set(catalog.map(product => product.category))]
  const products = catalog.filter(product => !category || product.category === category).sort(sorts[sort])

  return (
    <main className="theme-light" id="main">
      <section className="page-header">
        <div className="container">
          <span className="eyebrow">Shop Eshloria</span><h1>Our <em>Products</em></h1>
          <p>Every Eshloria product in one place — premium skincare for an effortless everyday glow.</p>
        </div>
      </section>
      <section className="section pt-10!" aria-label="Products">
        <div className="container">
          {catalog.length > 1 && <div className="shop-toolbar">
            <div className="filter-chips">
              {categories.length > 1 && ['', ...categories].map(option => (
                <button className="chip" type="button" key={option} aria-pressed={category === option} onClick={() => setCategory(option)}>{option || 'All'}</button>
              ))}
            </div>
            <div className="sort-control">
              <span className="result-count" aria-live="polite">{products.length} products</span>
              <label className="sr-only" htmlFor="sort">Sort products</label>
              <select id="sort" value={sort} onChange={event => setSort(event.target.value)}>
                <option value="featured">Sort: Featured</option>
                <option value="price-low">Price: Low to High</option>
                <option value="price-high">Price: High to Low</option>
                <option value="name">Name: A to Z</option>
              </select>
            </div>
          </div>}
          {status === 'loading' && <p role="status">Loading products…</p>}
          {status === 'error' && <div>
            <p role="alert">We couldn’t load the products.</p>
            <button className="btn btn--outline" type="button" onClick={retry}>Try again</button>
          </div>}
          {status === 'ready' && <ProductGrid products={products} catalogSize={catalog.length} />}
        </div>
      </section>
    </main>
  )
}

const isCutout = src => /\.png$/i.test(src)
const freeShipping = Number(STORE_SETTINGS.shippingFee) === 0

function Gallery({ product }) {
  const [active, setActive] = useState(0)
  const photos = [{ src: product.image, alt: product.imageAlt }, ...(product.gallery || [])]
  const photo = photos[active]
  return (
    <div className="product-media">
      <div className={`product-gallery ${isCutout(photo.src) ? '' : 'is-photo'}`}>
        {product.badge && product.inStock && <span className="badge">{product.badge}</span>}
        <img src={photo.src} alt={photo.alt} width="720" height="900" />
      </div>
      {photos.length > 1 && <div className="gallery-thumbs" aria-label="More photos">
        {photos.map(({ src, alt }, index) => (
          <button className={`thumb ${isCutout(src) ? 'thumb--contain' : ''}`} type="button" key={src}
            aria-pressed={active === index} aria-label={`Show photo ${index + 1}: ${alt}`} onClick={() => setActive(index)}>
            <img src={src} alt="" width="76" height="95" loading="lazy" />
          </button>
        ))}
      </div>}
    </div>
  )
}

function List({ items, className = 'check-list' }) {
  return <ul className={className}>{items.map(item => <li key={item}>{item}</li>)}</ul>
}

function Reviews({ product }) {
  const reviews = product.reviews || []
  const stars = rating => '★'.repeat(Math.min(5, Math.max(0, Math.round(rating)))).padEnd(5, '☆')
  if (!reviews.length) return (
    <div className="review-empty">
      <span className="stars" aria-hidden="true">☆☆☆☆☆</span>
      <p>No reviews yet. Reviews from verified buyers will appear here.</p>
      <a className="btn btn--outline" target="_blank" rel="noopener"
        href={whatsappUrl(`Hi Eshloria! I’d like to review ${product.name}.`)}>Write a Review on WhatsApp</a>
    </div>
  )
  const average = reviews.reduce((sum, review) => sum + Number(review.rating), 0) / reviews.length
  return (
    <>
      <p>{average.toFixed(1)} out of 5 · {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'}</p>
      <div className="review-list">{reviews.map(review => (
        <div className="review" key={`${review.name}-${review.text}`}>
          <div className="review__head"><span>{[review.name, review.city].filter(Boolean).join(', ')}</span>
            <span className="stars" aria-label={`${review.rating} out of 5 stars`}>{stars(review.rating)}</span></div>
          <p>{review.text}</p><span className="review__verified">✓ Verified buyer</span>
        </div>
      ))}</div>
    </>
  )
}

function ProductSections({ product }) {
  const sections = [
    ['benefits', 'Benefits & Ingredients', <><p>{product.description}</p>
      {product.ingredients?.length > 0 && <ul className="ing-grid">{product.ingredients.map(item => (
        <li key={item.name}><strong>{item.name}</strong><span>{item.benefit}</span></li>
      ))}</ul>}</>, true],
    ['who', 'Who Can Use It?', product.whoCanUse?.length > 0 && <List items={product.whoCanUse} />],
    ['apply', 'How to Apply', product.howToUse?.length > 0 && <><List items={product.howToUse} className="step-list" />
      {product.caution && <p className="caution-note"><strong>Caution:</strong> {product.caution}</p>}</>],
    ['safety', 'Safety & Test Reports', product.safety?.length > 0 && <List items={product.safety} />],
    ['delivery', 'Delivery & Returns', <><List items={[
      freeShipping ? 'Free shipping across India.' : `Delivery charge: ${price(STORE_SETTINGS.shippingFee)}.`,
      STORE_SETTINGS.deliveryInfo, STORE_SETTINGS.returnsInfo, 'Pay securely through Razorpay.',
    ].filter(Boolean)} />
      <div className="policy-links"><a className="link-underline" href="/shipping-policy">Shipping policy</a>
        <a className="link-underline" href="/refund-policy">Returns &amp; refunds</a></div></>],
    ['ingredients', 'Full Ingredient List', product.fullIngredients && <><p className="full-ingredients">{product.fullIngredients}</p>
      <p className="small">As printed on the pack. If you have a known allergy, please check this list before use.</p></>, true],
    ['reviews', 'Customer Reviews', <Reviews product={product} />, true],
    ['faqs', 'Frequently Asked Questions', product.faqs?.length > 0 && <div className="faq">{product.faqs.map(item => (
      <details key={item.q}><summary>{item.q}</summary><p>{item.a}</p></details>
    ))}</div>, true],
  ].filter(([, , content]) => content)
  return (
    <section className="section theme-light theme-cream" aria-label="Product details">
      <div className="container">
        <div className="section-head"><span className="eyebrow">Everything about {product.name}</span><h2>Know your <em>{product.name}</em></h2></div>
        <nav className="jump-nav" aria-label="Jump to a section">{sections.map(([id, title]) => <a href={`#${id}`} key={id}>{title}</a>)}</nav>
        <div className="info-grid">{sections.map(([id, title, content, wide]) => (
          <article className={`info-card ${wide ? 'info-card--wide' : ''}`} id={id} key={id} aria-labelledby={`${id}-title`}>
            <h2 id={`${id}-title`}>{title}</h2>{content}
          </article>
        ))}</div>
      </div>
    </section>
  )
}

function ProductStructuredData({ product }) {
  const url = 'https://eshloria.com/'
  const reviews = product.reviews || []
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: `${product.name} — ${product.tagline}`,
    image: [product.image, ...(product.gallery || []).map(photo => photo.src)].map(src => new URL(src, url).href),
    description: product.description,
    brand: { '@type': 'Brand', name: STORE_SETTINGS.storeName },
    offers: {
      '@type': 'Offer',
      url: new URL(productUrl(product.id), url).href,
      priceCurrency: 'INR',
      price: product.price,
      availability: product.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    },
  }
  if (reviews.length) {
    data.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: (reviews.reduce((sum, review) => sum + Number(review.rating), 0) / reviews.length).toFixed(1),
      reviewCount: reviews.length,
    }
  }
  return <script type="application/ld+json" dangerouslySetInnerHTML={{
    __html: JSON.stringify(data).replace(/</g, '\\u003c'),
  }} />
}

const publicProductId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

export function ProductPage({ productId }) {
  const id = publicProductId.test(productId) ? productId.toLowerCase() : Number(productId ?? PRODUCTS[0]?.id)
  return <ProductDetail key={id} id={id} />
}

function ProductDetail({ id }) {
  const navigate = useStorefrontNavigate()
  const validId = typeof id === 'string' || (Number.isSafeInteger(id) && id > 0)
  const [product, setProduct] = useState(null)
  const [status, setStatus] = useState(validId ? 'loading' : 'missing')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!validId) return
    let controller
    let hasProduct = false
    async function load({ background = false } = {}) {
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      try {
        const response = await fetch(`/api/products/${id}`, { signal, cache: 'no-store' })
        if (signal.aborted) return
        if (response.status === 404) {
          hasProduct = false
          setProduct(null)
          setStatus('missing')
          return
        }
        if (!response.ok) throw new Error('Product request failed')
        const item = await response.json()
        const receivedId = typeof id === 'string' ? item?.productId : item?.id
        if (receivedId !== id) throw new Error('Unexpected product')
        if (!signal.aborted) {
          hasProduct = true
          setProduct(item)
          setStatus('ready')
        }
      } catch {
        if (!signal.aborted && (!background || !hasProduct)) setStatus('error')
      }
    }

    function refresh() {
      if (document.visibilityState === 'visible') load({ background: true })
    }

    function restore(event) {
      if (event.persisted) refresh()
    }

    load()
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', restore)
    return () => {
      controller?.abort()
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', restore)
    }
  }, [id, validId, attempt])
  const [quantity, setQuantity] = useState(1)
  const [sticky, setSticky] = useState(false)
  const buyRow = useRef(null)
  const { add } = useCart()

  useEffect(() => {
    if (!product?.inStock || !buyRow.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => {
      setSticky(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0)
    })
    observer.observe(buyRow.current)
    return () => observer.disconnect()
  }, [product])

  useEffect(() => {
    document.title = product ? `${product.name} — ${product.tagline} | Eshloria Beauty & Wellness` : status === 'missing' ? 'Product not found | Eshloria' : 'Product | Eshloria'
    if (product) document.querySelector('meta[name="description"]')?.setAttribute('content', `${product.shortDescription} ${product.size} · ${price(product.price)}.`)
  }, [product, status])

  return (
    <main className="theme-light" id="main">
      <div className="container">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <a href="/">Home</a><span aria-hidden="true">/</span><a href="/shop">Products</a>
          <span aria-hidden="true">/</span><span aria-current="page">{product?.name || 'Product'}</span>
        </nav>
        {status === 'loading' && <p role="status">Loading product…</p>}
        {status === 'error' && <div>
          <p role="alert">We couldn’t load this product.</p>
          <button className="btn btn--outline" onClick={() => {
            setStatus('loading')
            setAttempt(value => value + 1)
          }}>Try again</button>
        </div>}
        {product && <div className="product-detail">
          <Gallery product={product} />
          <div className="product-info">
            <div className="product-heading-tools">
              <span className="eyebrow">{product.category}</span>
              <ProductShareButton product={product} />
            </div>
            <h1>{product.name}</h1>
            <p className="product-info__tagline">{product.tagline}</p>
            <p className="spec-line">{[product.spf, product.size].filter(Boolean).join(' | ')}</p>
            <div className="price-block"><Price product={product} /></div>
            <p className="tax-note">Inclusive of all taxes</p>
            {freeShipping && <p className="offer-pill">Free shipping offer</p>}
            <p className="product-info__desc">{product.shortDescription}</p>
            {product.highlights?.length > 0 && <List items={product.highlights} className="highlight-list" />}
            <div className="qty-row"><span>Quantity</span><Quantity value={quantity} onChange={setQuantity} disabled={!product.inStock} /></div>
            <div className="buy-actions" ref={buyRow}>
              <button type="button" className="btn btn--outline" disabled={!product.inStock}
                onClick={() => add(product, quantity)}>{product.inStock ? 'Add to Cart' : 'Out of Stock'}</button>
              <button type="button" className="btn btn--gold" disabled={!product.inStock} onClick={() => {
                add(product, quantity, false)
                navigate('/checkout')
              }}>Buy Now</button>
            </div>
            <List className="perks" items={[freeShipping ? 'Free shipping across India' : 'Delivery across India', 'Pay through Razorpay']} />
          </div>
        </div>}
        {status === 'missing' && <div className="not-found"><h1>Product not found</h1><a className="btn btn--gold" href="/shop">Browse the Shop</a></div>}
      </div>
      {product && <><ProductSections product={product} /><ProductStructuredData product={product} /></>}
      {sticky && <div className="sticky-buy is-visible theme-dark">
        <div className="sticky-buy__info"><span className="sticky-buy__name">{product.name}</span>
          <span className="sticky-buy__price">{price(product.price)}</span></div>
        <button type="button" className="btn btn--gold" onClick={() => add(product, quantity)}>Add to Bag</button>
      </div>}
    </main>
  )
}
