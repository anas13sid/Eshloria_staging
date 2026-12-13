import { createContext, useContext, useLayoutEffect, useState } from 'react'

const NavigationContext = createContext(null)
const entryKey = 'eshloriaScrollEntry'

export const useStorefrontNavigate = () => useContext(NavigationContext)

export function readRoute(url) {
  const page = url.pathname.replace(/^\/+|\/+$/g, '').replace(/\.html$/, '')
  return {
    page: !page || page === 'index' ? 'home' : page,
    productId: url.searchParams.get('id'),
    orderId: url.searchParams.get('order'),
    key: url.pathname + url.search,
  }
}

export function StorefrontNavigation({ initialRoute, isStorefrontPage, children }) {
  const [location, setLocation] = useState({ route: initialRoute })
  const [navigation] = useState(() => {
    const initialMetadata = {
      title: document.title,
      description: document.querySelector('meta[name="description"]')?.content,
    }
    const scrollPositions = new Map()
    let nextId = 0
    let currentKey
    let currentRoute = initialRoute

    function createEntry(state) {
      return { ...state, [entryKey]: `${Date.now()}-${nextId++}` }
    }

    function readEntry() {
      const state = history.state
      if (state?.[entryKey]) return state[entryKey]
      const newState = createEntry(state)
      history.replaceState(newState, '')
      return newState[entryKey]
    }

    function saveScroll() {
      scrollPositions.set(currentKey, { left: window.scrollX, top: window.scrollY })
    }

    function go(url, route = readRoute(url), replace = false) {
      saveScroll()
      if (url.href !== window.location.href) {
        if (replace) {
          history.replaceState(history.state, '', url)
        } else {
          const state = createEntry()
          history.pushState(state, '', url)
          currentKey = state[entryKey]
        }
      }
      const changedRoute = route.key !== currentRoute.key
      currentRoute = route
      setLocation({ route, hash: url.hash, changedRoute })
    }

    function handleClick(event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = event.target.closest?.('a[href]')
      if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return
      const url = new URL(link.href, window.location.href)
      if (url.origin !== window.location.origin) return
      const route = readRoute(url)
      if (!isStorefrontPage(route.page)) return
      const fragment = link.getAttribute('href').startsWith('#') || url.hash
      if (fragment && route.key === currentRoute.key) return
      event.preventDefault()
      go(url, route)
    }

    function handlePop() {
      const route = readRoute(new URL(window.location.href))
      saveScroll()
      currentKey = readEntry()
      if (route.key === currentRoute.key) return
      currentRoute = route
      setLocation({ route, hash: window.location.hash, position: scrollPositions.get(currentKey), changedRoute: true })
    }

    return {
      initialMetadata,
      navigate(href, { replace = false } = {}) { go(new URL(href, window.location.href), undefined, replace) },
      listen() {
        currentKey = readEntry()
        const previousRestoration = history.scrollRestoration
        history.scrollRestoration = 'manual'
        document.addEventListener('click', handleClick)
        window.addEventListener('popstate', handlePop)
        return () => {
          document.removeEventListener('click', handleClick)
          window.removeEventListener('popstate', handlePop)
          history.scrollRestoration = previousRestoration
        }
      },
    }
  })

  useLayoutEffect(() => navigation.listen(), [navigation])

  useLayoutEffect(() => {
    document.body.dataset.page = location.route.page
    if (location.hash === undefined) return
    if (location.changedRoute) {
      document.title = navigation.initialMetadata.title
      const { description } = navigation.initialMetadata
      if (description !== undefined) document.querySelector('meta[name="description"]')?.setAttribute('content', description)
    }

    const main = document.getElementById('main')
    if (main && !document.querySelector('dialog[open]')) {
      if (!main.hasAttribute('tabindex')) main.tabIndex = -1
      main.focus({ preventScroll: true })
    }
    const section = location.hash && document.getElementById(location.hash.slice(1))
    if (location.position) window.scrollTo({ ...location.position, behavior: 'instant' })
    else if (section) section.scrollIntoView()
    else window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [location, navigation])

  return <NavigationContext.Provider value={navigation.navigate}>
    {children(location.route)}
  </NavigationContext.Provider>
}
