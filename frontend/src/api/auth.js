import { clearDraft } from './orders.js'
import { useCallback, useEffect, useRef, useState } from 'react'

export async function authRequest(path, input, signal) {
  const options = input === undefined ? { signal } : {
    signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  }
  const response = await fetch('/api/auth/' + path, options)
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) {
    const error = new Error(result?.error || 'Account services are unavailable. Please try again.')
    error.retryAfter = Number(response.headers.get('Retry-After')) || 0
    throw error
  }
  return result
}

export function useCustomerSession() {
  const [customer, updateCustomer] = useState(undefined)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const lookup = useRef(null)

  const setCustomer = useCallback(value => {
    lookup.current?.abort()
    setError('')
    clearDraft()
    updateCustomer(value)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    lookup.current = controller
    authRequest('session', undefined, controller.signal).then(({ customer: current }) => {
      if (!controller.signal.aborted) updateCustomer(current)
    }).catch(error => {
      if (!controller.signal.aborted) setError(error.message)
    })
    return () => controller.abort()
  }, [attempt])

  function retry() {
    setError('')
    setAttempt(value => value + 1)
  }

  return { customer, setCustomer, error, retry }
}
