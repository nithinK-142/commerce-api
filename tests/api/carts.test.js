import assert from 'node:assert/strict'
import test from 'node:test'
import { activeCustomer, availableProduct } from './fixtures.js'
import { request, json } from './helpers.js'

test('cart supports item creation, replacement, patching and removal', async () => {
  const [customer, product] = await Promise.all([activeCustomer(), availableProduct()])
  const created = await request('/api/carts', {
    method: 'POST',
    body: json({ customer_id: Number(customer.id) }),
  })
  assert.equal(created.response.status, 201)

  const invalidItem = await request(`/api/carts/${created.body.id}/items`, {
    method: 'POST',
    body: json({ product_id: product.id, quantity: 0 }),
  })
  assert.equal(invalidItem.response.status, 400)

  const added = await request(`/api/carts/${created.body.id}/items`, {
    method: 'POST',
    body: json({ product_id: product.id, quantity: 1 }),
  })
  assert.equal(added.response.status, 201)

  const detail = await request(`/api/carts/${created.body.id}`)
  assert.equal(detail.response.status, 200)
  const itemID = detail.body.items[0].id

  const patched = await request(`/api/carts/${created.body.id}/items/${itemID}`, {
    method: 'PATCH',
    body: json({ quantity: 2 }),
  })
  assert.equal(patched.response.status, 200)

  const replaced = await request(`/api/carts/${created.body.id}/items/${itemID}`, {
    method: 'PUT',
    body: json({ quantity: 1 }),
  })
  assert.equal(replaced.response.status, 200)

  const removed = await request(`/api/carts/${created.body.id}/items/${itemID}`, { method: 'DELETE' })
  assert.equal(removed.response.status, 204)
})

test('cart can be abandoned once', async () => {
  const customer = await activeCustomer()
  const created = await request('/api/carts', {
    method: 'POST',
    body: json({ customer_id: Number(customer.id) }),
  })
  assert.equal(created.response.status, 201)

  const deleted = await request(`/api/carts/${created.body.id}`, { method: 'DELETE' })
  assert.equal(deleted.response.status, 204)
  const repeated = await request(`/api/carts/${created.body.id}`, { method: 'DELETE' })
  assert.equal(repeated.response.status, 409)
})
