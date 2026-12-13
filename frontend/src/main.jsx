import { createRoot, hydrateRoot } from 'react-dom/client'
import App, { isStorefrontPage } from './App.jsx'
import { PRODUCTS } from './catalog.js'
import { readRoute, StorefrontNavigation } from './navigation.jsx'
import './storefront.css'

const root = document.getElementById('root')
const initialRoute = readRoute(new URL(window.location.href))
const { page, productId } = initialRoute
document.body.dataset.page = page
const app = page === 'admin' ? <App page={page} /> : (
  <StorefrontNavigation initialRoute={initialRoute} isStorefrontPage={isStorefrontPage}>
    {route => <App page={route.page} productId={route.productId} orderId={route.orderId} routeKey={route.key} />}
  </StorefrontNavigation>
)

if (root.hasChildNodes() && (page !== 'product' || productId === null || Number(productId) === PRODUCTS[0]?.id)) {
  hydrateRoot(root, app)
} else {
  createRoot(root).render(app)
}
