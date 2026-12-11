import assert from 'node:assert/strict'
import test from 'node:test'
import { activeCustomer, availableProduct } from './fixtures.js'
import { request, json } from './helpers.js'

test('cart checkout creates an order and converts the cart', async () => {
  const [customer, product] = await Promise.all([activeCustomer(), availableProduct()])
  const cart = await request('/api/carts', {
    method: 'POST',
    body: json({ customer_id: Number(customer.id) }),
  })
  assert.equal(cart.response.status, 201)

  const item = await request(`/api/carts/${cart.body.id}/items`, {
    method: 'POST',
    body: json({ product_id: Number(product.id), quantity: 1 }),
  })
  assert.equal(item.response.status, 201)

  const checkout = await request(`/api/carts/${cart.body.id}/checkout`, {
    method: 'POST',
    body: json({ payment_method: 'upi' }),
  })
  assert.equal(checkout.response.status, 201)
  assert.ok(checkout.body.order_number)
  assert.ok(Number(checkout.body.grand_total) > 0)

  const [cartDetail, orderDetail] = await Promise.all([
    request(`/api/carts/${cart.body.id}`),
    request(`/api/orders/${checkout.body.id}`),
  ])
  assert.equal(cartDetail.response.status, 200)
  assert.equal(cartDetail.body.status, 'converted')
  assert.equal(orderDetail.response.status, 200)
  assert.equal(orderDetail.body.items.length, 1)
  assert.ok(orderDetail.body.payments.length > 0)
  assert.ok(orderDetail.body.shipments.length > 0)
})

test('empty cart cannot be checked out', async () => {
  const customer = await activeCustomer()
  const cart = await request('/api/carts', {
    method: 'POST',
    body: json({ customer_id: Number(customer.id) }),
  })
  const checkout = await request(`/api/carts/${cart.body.id}/checkout`, {
    method: 'POST',
    body: json({ payment_method: 'upi' }),
  })
  assert.equal(checkout.response.status, 400)
  assert.equal(checkout.body.code, 'INVALID_ORDER_ITEMS')
})
