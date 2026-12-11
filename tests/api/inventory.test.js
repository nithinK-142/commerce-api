import assert from 'node:assert/strict'
import test from 'node:test'
import { availableProduct } from './fixtures.js'
import { request, json } from './helpers.js'

test('inventory lists stock, exposes movements and records adjustments', async () => {
  const product = await availableProduct()

  const list = await request('/api/inventory?page=1&limit=10')
  assert.equal(list.response.status, 200)
  assert.ok(list.body.data.length > 0)

  const movements = await request(`/api/inventory/${product.id}/movements?limit=10`)
  assert.equal(movements.response.status, 200)
  assert.ok(Array.isArray(movements.body.data))

  const invalid = await request(`/api/inventory/${product.id}/adjust`, {
    method: 'POST',
    body: json({ quantity_delta: 0 }),
  })
  assert.equal(invalid.response.status, 400)

  const insufficient = await request(`/api/inventory/${product.id}/adjust`, {
    method: 'POST',
    body: json({ quantity_delta: -(Number(product.stock) + 1) }),
  })
  assert.equal(insufficient.response.status, 409)

  const adjusted = await request(`/api/inventory/${product.id}/adjust`, {
    method: 'POST',
    body: json({ quantity_delta: 1, reason: 'API integration test' }),
  })
  assert.equal(adjusted.response.status, 200)
  assert.equal(Number(adjusted.body.stock), Number(product.stock) + 1)
})
