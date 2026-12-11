import assert from 'node:assert/strict'
import test from 'node:test'
import { createOrder } from './fixtures.js'
import { request, json } from './helpers.js'

test('shipments expose tracking history and accept status updates', async () => {
  const { order } = await createOrder()
  const orderDetail = await request(`/api/orders/${order.id}`)
  assert.equal(orderDetail.response.status, 200)
  const shipment = orderDetail.body.shipments[0]

  const list = await request('/api/shipments?limit=10')
  assert.equal(list.response.status, 200)
  assert.ok(list.body.data.some((item) => String(item.id) === String(shipment.id)))

  const detail = await request(`/api/shipments/${shipment.id}`)
  assert.equal(detail.response.status, 200)
  assert.ok(Array.isArray(detail.body.events))

  const invalid = await request(`/api/shipments/${shipment.id}/status`, {
    method: 'PATCH',
    body: json({ status: 'unknown' }),
  })
  assert.equal(invalid.response.status, 400)

  const pickedUp = await request(`/api/shipments/${shipment.id}/status`, {
    method: 'PATCH',
    body: json({ status: 'picked_up', location: 'Test warehouse' }),
  })
  assert.equal(pickedUp.response.status, 200)
  assert.equal(pickedUp.body.status, 'picked_up')

  const delivered = await request(`/api/shipments/${shipment.id}/status`, {
    method: 'PATCH',
    body: json({ status: 'delivered' }),
  })
  assert.equal(delivered.response.status, 200)
  assert.equal(delivered.body.status, 'delivered')
})
