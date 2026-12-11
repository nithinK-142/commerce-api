import '../../src/env.js'

const baseURL = (process.env.API_BASE_URL || 'http://127.0.0.1:3001').replace(/\/$/, '')

export const json = (value) => JSON.stringify(value)

export async function request(path, options = {}) {
  const { timeout = 15000, ...fetchOptions } = options
  const headers = new Headers(fetchOptions.headers || {})
  const method = String(fetchOptions.method || 'GET').toUpperCase()

  if (fetchOptions.body != null && !headers.has('content-type')) {
    headers.set('content-type', 'application/json')
  }

  const response = await fetch(new URL(path, `${baseURL}/`), {
    ...fetchOptions,
    method,
    headers,
    signal: fetchOptions.signal || AbortSignal.timeout(timeout),
  })

  let body = null
  if (!['HEAD'].includes(method) && ![204, 304].includes(response.status)) {
    const text = await response.text()
    if (text) {
      try {
        body = JSON.parse(text)
      } catch {
        body = text
      }
    }
  }

  return { response, body }
}
