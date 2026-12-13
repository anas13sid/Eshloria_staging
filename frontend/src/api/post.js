async function request(path, options) {
  const response = await fetch(path, options)
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) {
    const error = new Error(result?.error || 'Request failed. Please try again.')
    error.code = result?.code
    error.status = response.status
    error.quote = result?.quote
    throw error
  }
  return result
}

export const get = (path, signal) => request(path, { signal })

export const post = (path, data, headers) => request(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(data),
})
