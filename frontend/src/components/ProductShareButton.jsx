import { useEffect, useRef, useState } from 'react'
import { productUrl } from '../store.jsx'

export default function ProductShareButton({ product }) {
  const [copied, setCopied] = useState(false)
  const [manualUrl, setManualUrl] = useState('')
  const linkInput = useRef(null)

  useEffect(() => {
    if (manualUrl) linkInput.current?.focus()
  }, [manualUrl])

  async function shareProduct() {
    setCopied(false)
    setManualUrl('')
    const canonical = document.querySelector('link[rel="canonical"]')?.href || window.location.origin
    const url = new URL(productUrl(product.productId ?? product.id), canonical).href

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: product.name + ' | Eshloria', url })
        return
      } catch (error) {
        if (error?.name === 'AbortError') return
      }
    }

    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      setManualUrl(url)
    }
  }

  return <div className="product-share">
    <button type="button" className="product-share__button" onClick={shareProduct}
      aria-label={copied ? `Copied link for ${product.name}` : `Share ${product.name}`}
      title={copied ? 'Link copied' : 'Share product'}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
        {copied ? <path d="m5 12 4 4L19 6" /> : <>
          <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="5" r="3" />
          <circle cx="18" cy="19" r="3" />
        </>}
      </svg>
    </button>
    <span className="sr-only" role="status">{copied ? 'Product link copied.' : ''}</span>
    {manualUrl && <label className="product-share__manual">Copy product link
      <input ref={linkInput} type="url" value={manualUrl} readOnly onFocus={event => event.currentTarget.select()} />
    </label>}
  </div>
}
