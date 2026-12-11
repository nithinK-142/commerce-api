import assert from 'node:assert/strict'
import test from 'node:test'
import { createCustomer } from './fixtures.js'
import { request, json } from './helpers.js'

test('customer create, duplicate detection, update and deactivate', async () => {
  const customer = await createCustomer()
  const duplicate = await request('/api/customers', { method: 'POST', body: json(customer.input) })
  assert.equal(duplicate.response.status, 409)
  assert.equal(duplicate.body.code, 'DUPLICATE_RESOURCE')

  const detail = await request(`/api/customers/${customer.id}`)
  assert.equal(detail.response.status, 200)
  assert.equal(detail.body.email, customer.input.email)

  const invalidUpdate = await request(`/api/customers/${customer.id}`, {
    method: 'PUT',
    body: json({ ...customer.input, status: 'unknown' }),
  })
  assert.equal(invalidUpdate.response.status, 422)

  const updated = await request(`/api/customers/${customer.id}`, {
    method: 'PUT',
    body: json({ ...customer.input, first_name: 'Updated', status: 'active', marketing_opt_in: true }),
  })
  assert.equal(updated.response.status, 200)
  assert.equal(updated.body.first_name, 'Updated')

  const deleted = await request(`/api/customers/${customer.id}`, { method: 'DELETE' })
  assert.equal(deleted.response.status, 204)
  const repeatedDelete = await request(`/api/customers/${customer.id}`, { method: 'DELETE' })
  assert.equal(repeatedDelete.response.status, 409)
})

test('customer addresses validate required fields and appear in customer detail', async () => {
  const customer = await createCustomer()
  const invalid = await request(`/api/customers/${customer.id}/addresses`, {
    method: 'POST',
    body: json({ recipient: 'API Test' }),
  })
  assert.equal(invalid.response.status, 400)

  const created = await request(`/api/customers/${customer.id}/addresses`, {
    method: 'POST',
    body: json({
      recipient: 'API Test',
      address_line_1: '100 Test Street',
      city: 'Bengaluru',
      state: 'Karnataka',
      postal_code: '560001',
      country_code: 'IN',
      is_default: true,
    }),
  })
  assert.equal(created.response.status, 201)
  assert.equal(created.body.city, 'Bengaluru')

  const detail = await request(`/api/customers/${customer.id}`)
  assert.equal(detail.response.status, 200)
  assert.equal(detail.body.addresses.length, 1)
  assert.equal(detail.body.addresses[0].city, 'Bengaluru')

  const listed = await request(`/api/customers?q=${encodeURIComponent(customer.input.email)}`)
  assert.equal(listed.response.status, 200)
  assert.equal(listed.body.data[0].city, 'Bengaluru')

  const orders = await request(`/api/customers/${customer.id}/orders`)
  assert.equal(orders.response.status, 200)
  assert.equal(orders.body.data.length, 0)
})

test('customer list supports search and pagination', async () => {
  const { response, body } = await request('/api/customers?status=active&page=1&limit=10')
  assert.equal(response.status, 200)
  assert.equal(body.data.length, 10)
  assert.ok(body.pagination.total >= 10)
})
