import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { request, json } from './helpers.js'

export async function activeCustomer() {
  const { response, body } = await request('/api/customers?status=active&limit=10')
  assert.equal(response.status, 200)
  const customer = body.data[0]
  assert.ok(customer, 'seeded active customer is required')
  return customer
}

export async function availableProduct(minimumStock = 20) {
  const { response, body } = await request(`/api/products?in_stock=true&min_stock=${minimumStock}&limit=100&sort=popular`)
  assert.equal(response.status, 200)
  const product = body.data.find((item) => Number(item.stock) >= minimumStock)
  assert.ok(product, 'seeded in-stock product is required')
  return product
}

export async function createCustomer() {
  const input = {
    first_name: 'API',
    last_name: 'Test',
    email: `api-${randomUUID()}@example.test`,
    phone: '9876543210',
  }
  const result = await request('/api/customers', { method: 'POST', body: json(input) })
  assert.equal(result.response.status, 201)
  return { ...result.body, input }
}

export async function createOrder(paymentMethod = 'upi') {
  const [customer, product] = await Promise.all([activeCustomer(), availableProduct()])
  const result = await request('/api/orders', {
    method: 'POST',
    body: json({
      customer_id: Number(customer.id),
      items: [{ product_id: Number(product.id), quantity: 1 }],
      payment_method: paymentMethod,
      source: 'api-test',
    }),
  })
  assert.equal(result.response.status, 201)
  return { order: result.body, customer, product }
}
