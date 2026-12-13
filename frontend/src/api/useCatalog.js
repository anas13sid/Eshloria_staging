import { useEffect, useState } from 'react'

export function useCatalog(enabled = true) {
  const [catalog, setCatalog] = useState([])
  const [status, setStatus] = useState('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    async function loadCatalog() {
      try {
        const response = await fetch('/api/products', { signal: controller.signal })
        if (!response.ok) throw new Error('Catalog request failed')
        const items = await response.json()
        if (!Array.isArray(items)) throw new Error('Invalid catalog')
        if (!controller.signal.aborted) {
          setCatalog(items)
          setStatus('ready')
        }
      } catch {
        if (!controller.signal.aborted) setStatus('error')
      }
    }
    loadCatalog()
    return () => controller.abort()
  }, [attempt, enabled])

  function retry() {
    setStatus('loading')
    setAttempt(value => value + 1)
  }
  return { catalog, status, retry }
}
