import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { PRODUCTS, STORE_SETTINGS } from './catalog.js'

const cartKey = 'eshloria_cart'
const CartContext = createContext(null)
export const MAX_QTY = 10
export const productById = id => PRODUCTS.find(product => product.id === Number(id))
export const productUrl = id => `/product?id=${encodeURIComponent(id)}`
export const price = amount => `₹${Number(amount).toLocaleString('en-IN')}`
export const discounted = product => product.mrp > product.price
export const storeLinks = {
  phone: `tel:${STORE_SETTINGS.phoneDisplay.replace(/[^\d+]/g, '')}`,
  email: `mailto:${STORE_SETTINGS.email}`,
  whatsapp: `https://wa.me/${STORE_SETTINGS.whatsappNumber}`,
}

export function whatsappUrl(message) {
  return `${storeLinks.whatsapp}?text=${encodeURIComponent(message)}`
}

function readCart() {
  try {
    const items = JSON.parse(localStorage.getItem(cartKey))
    if (Array.isArray(items)) {
      return items.filter(item => item && (typeof item.id === 'number' || typeof item.id === 'string') && Number.isSafeInteger(Number(item.id)) && Number(item.id) > 0 && Number.isInteger(item.qty) && item.qty > 0)
        .map(item => ({ id: Number(item.id), qty: Math.min(item.qty, MAX_QTY), ...(item.skuId ? { skuId: item.skuId } : {}) }))
    }
  } catch {
    // The storefront can still operate when browser storage is unavailable.
  }
  return []
}

export function CartProvider({ children }) {
  const [items, setItems] = useState([])
  const [ready, setReady] = useState(false)
  const [notice, setNotice] = useState(null)
  const timer = useRef(null)

  useEffect(() => {
    setItems(readCart())
    setReady(true)
    function sync(event) {
      if (event.key === cartKey || event.key === null) setItems(readCart())
    }
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('storage', sync)
      clearTimeout(timer.current)
    }
  }, [])

  function update(change) {
    const next = change(ready ? items : readCart())
    setItems(next)
    try { localStorage.setItem(cartKey, JSON.stringify(next)) } catch { /* Keep session state. */ }
  }

  function add(product, qty = 1, notify = true) {
    if (!product?.inStock) return
    const { id, skuId } = product
    update(current => current.some(item => item.id === id)
      ? current.map(item => item.id === id ? { ...item, skuId: skuId ?? item.skuId, qty: Math.min(item.qty + qty, MAX_QTY) } : item)
      : [...current, { id, skuId, qty: Math.min(qty, MAX_QTY) }])
    if (notify) {
      clearTimeout(timer.current)
      setNotice(`${product.name} added to your bag`)
      timer.current = setTimeout(() => setNotice(null), 2800)
    }
  }

  const cart = {
    ready, items, add,
    count: items.reduce((sum, item) => sum + item.qty, 0),
    setQty: (id, qty) => update(current => current.map(item => item.id === id
      ? { ...item, qty: Math.max(1, Math.min(qty, MAX_QTY)) } : item)),
    remove: id => update(current => current.filter(item => item.id !== id)),
    clear: () => update(() => []),
  }

  return (
    <CartContext.Provider value={cart}>
      {children}
      <div role="status" className={notice ? 'toast is-visible' : 'sr-only'}>
        {notice && <>{notice} <a href="/cart">View bag</a></>}
      </div>
    </CartContext.Provider>
  )
}

export function useCart() {
  return useContext(CartContext)
}

export function useHeroTilt() {
  const ref = useRef(null)
  useEffect(() => {
    const stage = ref.current
    if (!stage || !matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return
    function move(event) {
      const box = stage.getBoundingClientRect()
      const x = (event.clientX - box.left) / box.width - 0.5
      const y = (event.clientY - box.top) / box.height - 0.5
      stage.style.setProperty('--rx', `${-y * 14}deg`)
      stage.style.setProperty('--ry', `${x * 14}deg`)
    }
    function reset() {
      stage.style.removeProperty('--rx')
      stage.style.removeProperty('--ry')
    }
    stage.classList.add('is-interactive')
    stage.addEventListener('pointermove', move)
    stage.addEventListener('pointerleave', reset)
    return () => {
      stage.removeEventListener('pointermove', move)
      stage.removeEventListener('pointerleave', reset)
      stage.classList.remove('is-interactive')
      reset()
    }
  }, [])
  return ref
}
