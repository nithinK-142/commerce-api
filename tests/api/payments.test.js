import assert from 'node:assert/strict'
import test from 'node:test'
import { createOrder } from './fixtures.js'
import { request, json } from './helpers.js'

async function paymentForNewOrder() {
  const { order } = await createOrder()
  const detail = await request(`/api/orders/${order.id}`)
  assert.equal(detail.response.status, 200)
  return detail.body.payments[0]
}

test('payments support lookup, partial refund and full refund', async () => {
  const payment = await paymentForNewOrder()

  const list = await request('/api/payments?status=captured&limit=10')
  assert.equal(list.response.status, 200)
  assert.ok(list.body.data.some((item) => String(item.id) === String(payment.id)))

  const detail = await request(`/api/payments/${payment.id}`)
  assert.equal(detail.response.status, 200)
  assert.equal(detail.body.status, 'captured')

  const partial = await request(`/api/payments/${payment.id}/refund`, {
    method: 'POST',
    body: json({ amount: 1 }),
  })
  assert.equal(partial.response.status, 200)
  assert.equal(partial.body.status, 'partially_refunded')

  const full = await request(`/api/payments/${payment.id}/refund`, { method: 'POST' })
  assert.equal(full.response.status, 200)
  assert.equal(full.body.status, 'refunded')

  const repeated = await request(`/api/payments/${payment.id}/refund`, { method: 'POST' })
  assert.equal(repeated.response.status, 409)
})

test('payments reject invalid and excessive refunds', async () => {
  const payment = await paymentForNewOrder()
  const excessive = await request(`/api/payments/${payment.id}/refund`, {
    method: 'POST',
    body: json({ amount: Number(payment.amount) + 1 }),
  })
  assert.equal(excessive.response.status, 422)

  const invalidID = await request('/api/payments/not-a-number')
  assert.equal(invalidID.response.status, 400)

  const missing = await request('/api/payments/999999999')
  assert.equal(missing.response.status, 404)
})
