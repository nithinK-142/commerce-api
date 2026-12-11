import assert from 'node:assert/strict'
import test from 'node:test'
import { request } from './helpers.js'

test('sales and funnel reports return their expected sections', async () => {
  const [sales, funnel] = await Promise.all([
    request('/api/reports/sales?days=30'),
    request('/api/reports/funnel?days=30'),
  ])

  assert.equal(sales.response.status, 200)
  assert.ok(Array.isArray(sales.body.daily))
  assert.ok(Array.isArray(sales.body.categories))
  assert.ok(Array.isArray(sales.body.top_products))

  assert.equal(funnel.response.status, 200)
  assert.ok(Array.isArray(funnel.body.carts))
  assert.ok(Array.isArray(funnel.body.orders))
  assert.ok(Array.isArray(funnel.body.payments))
})
