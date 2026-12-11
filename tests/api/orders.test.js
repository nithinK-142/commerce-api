import assert from 'node:assert/strict'
import test from 'node:test'
import { createOrder } from './fixtures.js'
import { request, json } from './helpers.js'

test('orders can be listed, inspected and advanced through valid states', async () => {
  const { order } = await createOrder()

  const detail = await request(`/api/orders/${order.id}`)
  assert.equal(detail.response.status, 200)
  assert.equal(detail.body.id, order.id)
  assert.equal(detail.body.items.length, 1)
  assert.equal(detail.body.payments.length, 1)
  assert.equal(detail.body.shipments.length, 1)

  const list = await request(`/api/orders?status=processing&q=${encodeURIComponent(order.order_number)}`)
  assert.equal(list.response.status, 200)
  assert.ok(list.body.data.some((item) => String(item.id) === String(order.id)))

  const updated = await request(`/api/orders/${order.id}/status`, {
    method: 'PATCH',
    body: json({ status: 'packed' }),
  })
  assert.equal(updated.response.status, 200)
  assert.equal(updated.body.status, 'packed')

  const invalidTransition = await request(`/api/orders/${order.id}/status`, {
    method: 'PATCH',
    body: json({ status: 'delivered' }),
  })
  assert.equal(invalidTransition.response.status, 409)
})

test('order filters and identifiers reject invalid values', async () => {
  const invalidFilter = await request('/api/orders?status=unknown')
  assert.equal(invalidFilter.response.status, 400)

  const invalidID = await request('/api/orders/not-a-number')
  assert.equal(invalidID.response.status, 400)

  const missing = await request('/api/orders/999999999')
  assert.equal(missing.response.status, 404)
})

test('order creation validates payment method and supports cash on delivery', async () => {
  const { customer, product } = await createOrder()

  const invalidMethod = await request('/api/orders', {
    method: 'POST',
    body: json({
      customer_id: customer.id,
      items: [{ product_id: product.id, quantity: 1 }],
      payment_method: 'crypto',
    }),
  })
  assert.equal(invalidMethod.response.status, 400)
  assert.equal(invalidMethod.body.code, 'INVALID_PAYMENT_METHOD')

  const cod = await request('/api/orders', {
    method: 'POST',
    body: json({
      customer_id: customer.id,
      items: [{ product_id: product.id, quantity: 1 }],
      payment_method: 'cod',
    }),
  })
  assert.equal(cod.response.status, 201)
  assert.equal(cod.body.status, 'confirmed')
  assert.equal(cod.body.payment_status, 'pending')
})
