import assert from 'node:assert/strict'
import test from 'node:test'
import { request, json } from './helpers.js'

test('HTTP methods, redirects, caching and missing routes follow protocol rules', async () => {
  const head = await request('/health', { method: 'HEAD' })
  assert.equal(head.response.status, 200)
  assert.equal(head.body, null)

  const options = await request('/api/products/1', { method: 'OPTIONS' })
  assert.equal(options.response.status, 204)
  assert.match(options.response.headers.get('allow'), /GET/)
  assert.match(options.response.headers.get('allow'), /HEAD/)
  assert.match(options.response.headers.get('allow'), /OPTIONS/)

  const unsupported = await request('/api/categories', { method: 'PUT', body: json({}) })
  assert.equal(unsupported.response.status, 405)
  assert.match(unsupported.response.headers.get('allow'), /GET/)

  const missing = await request('/api/route-that-does-not-exist')
  assert.equal(missing.response.status, 404)
  assert.equal(missing.body.code, 'ROUTE_NOT_FOUND')

  const redirect = await request('/api/simulate/redirect', { redirect: 'manual' })
  assert.equal(redirect.response.status, 302)
  assert.equal(redirect.response.headers.get('location'), '/api/overview')

  const cached = await request('/api/simulate/cache')
  assert.equal(cached.response.status, 200)
  assert.equal(cached.body.cached, true)

  const unchanged = await request('/api/simulate/cache', {
    headers: { 'if-none-match': cached.response.headers.get('etag') },
  })
  assert.equal(unchanged.response.status, 304)
  assert.equal(unchanged.body, null)
})

test('request parser rejects malformed, unsupported and oversized bodies', async () => {
  const malformed = await request('/api/customers', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{',
  })
  assert.equal(malformed.response.status, 400)
  assert.equal(malformed.body.code, 'INVALID_JSON')

  const unsupported = await request('/api/customers', {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: '{"first_name":"Test"}',
  })
  assert.equal(unsupported.response.status, 415)

  const oversized = await request('/api/customers', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: json({ padding: 'x'.repeat(600 * 1024) }),
  })
  assert.equal(oversized.response.status, 413)
})
