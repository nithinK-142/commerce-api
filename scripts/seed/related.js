import { faker } from '@faker-js/faker'
import config from '../../src/config.js'
import * as db from '../../src/db.js'
import { weighted, pickMany, chance, round, pastDate, pick, insertRows, buildValues, indianCities } from './helpers.js'

export async function seedCarts(client, customers, products, count) {
  console.log(`Creating ${count.toLocaleString()} carts...`)
  const cartRows = []
  for (let id = 1; id <= count; id += 1) {
    const createdAt = pastDate(30)
    cartRows.push([
      id, `CRT-${String(id).padStart(9, '0')}`, faker.number.int({ min: 1, max: customers }),
      weighted([['active', 48], ['abandoned', 42], ['expired', 10]]), 'INR', 0, 0, 0,
      new Date(createdAt.getTime() + 7 * 86400000), null, createdAt, createdAt,
    ])
  }
  await insertRows(client, 'carts', ['id', 'cart_number', 'customer_id', 'status', 'currency', 'subtotal', 'discount_total', 'item_count', 'expires_at', 'converted_order_id', 'created_at', 'updated_at'], cartRows)

  const itemRows = []
  const totals = new Map()
  for (let cartID = 1; cartID <= count; cartID += 1) {
    const selected = pickMany(products, 1, 5)
    let subtotal = 0
    let countItems = 0
    for (const product of selected) {
      const quantity = faker.number.int({ min: 1, max: 3 })
      itemRows.push([cartID, product.id, quantity, product.price])
      subtotal += quantity * product.price
      countItems += quantity
    }
    totals.set(cartID, { subtotal: round(subtotal), count: countItems })
  }
  await insertRows(client, 'cart_items', ['cart_id', 'product_id', 'quantity', 'unit_price'], itemRows)
  const cartTotals = [...totals].map(([cartID, total]) => [cartID, total.subtotal, total.count])
  for (let offset = 0; offset < cartTotals.length; offset += 500) {
    const batch = buildValues(cartTotals.slice(offset, offset + 500), ['bigint', 'numeric', 'integer'])
    await client.query(`UPDATE carts AS c SET subtotal=v.subtotal,item_count=v.item_count FROM (VALUES ${batch.tuples}) AS v(id,subtotal,item_count) WHERE c.id=v.id`, batch.values)
  }
}

export async function seedReviews(client, products, customers, perProduct) {
  console.log(`Creating product reviews (${perProduct} per product)...`)
  const rows = []
  const titles = ['Worth the price', 'Does the job', 'Better than expected', 'Could be improved', 'Great quality', 'Fast delivery', 'Not as described']
  for (const product of products) {
    const amount = faker.number.int({ min: Math.max(1, perProduct - 1), max: perProduct + 1 })
    for (let index = 0; index < amount; index += 1) {
      rows.push([
        product.id, faker.number.int({ min: 1, max: customers }), null,
        faker.number.int({ min: 2, max: 5 }), pick(titles), faker.lorem.sentences({ min: 1, max: 3 }),
        chance(62), weighted([['published', 92], ['pending', 6], ['rejected', 2]]), pastDate(180),
      ])
    }
  }
  await insertRows(client, 'reviews', ['product_id', 'customer_id', 'order_id', 'rating', 'title', 'body', 'is_verified_purchase', 'status', 'created_at'], rows)
  await client.query(`UPDATE products p SET
    rating = COALESCE(r.rating, 0),
    review_count = COALESCE(r.review_count, 0)
  FROM (
    SELECT product_id, ROUND(AVG(rating)::numeric, 2) AS rating, COUNT(*)::integer AS review_count
    FROM reviews WHERE status = 'published' GROUP BY product_id
  ) r WHERE p.id = r.product_id`)
}

export async function resetData(client) {
  console.warn(`Resetting data inside schema "${config.databaseSchema}" only.`)
  const tables = [
    'coupon_redemptions', 'reviews', 'inventory_movements', 'shipment_events', 'shipments',
    'payments', 'order_items', 'cart_items', 'carts', 'orders', 'addresses', 'customers',
    'products', 'brands', 'categories', 'coupons', 'webhook_events', 'idempotency_keys',
  ]
  await client.query(`TRUNCATE TABLE ${tables.map(db.table).join(', ')} RESTART IDENTITY CASCADE`)
}

export async function syncSequences(client) {
  for (const table of ['categories', 'brands', 'products', 'customers', 'addresses', 'carts', 'shipments', 'coupons']) {
    await client.query(`SELECT setval(pg_get_serial_sequence($1, 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 1), TRUE)`, [db.table(table)])
  }
}

export async function currentCounts(client) {
  const result = await client.query(`
    SELECT
      (SELECT COUNT(*) FROM customers) AS customers,
      (SELECT COUNT(*) FROM products) AS products,
      (SELECT COUNT(*) FROM orders) AS orders
  `)
  return result.rows[0]
}
