import assert from 'node:assert/strict'
import test from 'node:test'
import { request } from './helpers.js'

test('catalog collections return data and pagination', async () => {
  const categories = await request('/api/categories')
  assert.equal(categories.response.status, 200)
  assert.ok(categories.body.data.length > 0)

  const brands = await request('/api/brands?page=1&limit=10')
  assert.equal(brands.response.status, 200)
  assert.equal(brands.body.data.length, 10)
  assert.ok(brands.body.pagination.total >= 10)

  const products = await request('/api/products?page=1&limit=12&sort=popular')
  assert.equal(products.response.status, 200)
  assert.equal(products.body.data.length, 12)
  assert.ok(products.body.data[0].sku)
  assert.ok(products.body.pagination.total > 12)
})

test('catalog filters and product details use seeded relations', async () => {
  const categories = await request('/api/categories')
  const category = categories.body.data[0]
  const filtered = await request(`/api/products?category=${encodeURIComponent(category.slug)}&min_price=1&max_price=5000`)
  assert.equal(filtered.response.status, 200)
  assert.ok(filtered.body.data.every((product) => product.category === category.name))

  const products = await request('/api/products?in_stock=true&limit=10')
  const product = products.body.data[0]
  assert.ok(product)
  const detail = await request(`/api/products/${product.id}`)
  assert.equal(detail.response.status, 200)
  assert.ok(Array.isArray(detail.body.reviews))
  assert.ok(Array.isArray(detail.body.related))
})

test('search and invalid catalog filters return the expected contract', async () => {
  const search = await request('/api/search?q=wireless')
  assert.equal(search.response.status, 200)
  assert.ok(Array.isArray(search.body.data))

  const shortSearch = await request('/api/search?q=x')
  assert.equal(shortSearch.response.status, 400)
  assert.equal(shortSearch.body.code, 'SEARCH_TOO_SHORT')

  const invalidStock = await request('/api/products?min_stock=invalid')
  assert.equal(invalidStock.response.status, 400)
  const invalidSort = await request('/api/products?sort=unknown')
  assert.equal(invalidSort.response.status, 400)
})

test('overview aggregates commerce data', async () => {
  const { response, body } = await request('/api/overview')
  assert.equal(response.status, 200)
  assert.ok(body.products > 0)
  assert.ok(body.customers > 0)
  assert.ok(body.revenue)
  assert.ok(Array.isArray(body.low_stock))
  assert.ok(Array.isArray(body.recent_orders))
})
