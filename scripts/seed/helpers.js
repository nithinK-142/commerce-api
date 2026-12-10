import { faker } from '@faker-js/faker'

export const profiles = {
  small: { customers: 300, products: 120, orders: 1200 },
  standard: { customers: 2500, products: 1000, orders: 15000 },
  large: { customers: 10000, products: 2500, orders: 75000 },
}

export const categories = [
  ['Electronics', 'Consumer electronics and accessories'],
  ['Computers', 'Laptops, components and peripherals'],
  ['Phones', 'Mobile devices and accessories'],
  ['Audio', 'Headphones, speakers and audio equipment'],
  ['Cameras', 'Cameras, lenses and photography gear'],
  ['Home & Kitchen', 'Home appliances and kitchen equipment'],
  ['Furniture', 'Home and office furniture'],
  ['Fashion', 'Clothing and everyday wear'],
  ['Shoes', 'Footwear for work, sport and casual use'],
  ['Beauty', 'Personal care, skincare and beauty products'],
  ['Sports', 'Fitness and outdoor equipment'],
  ['Books', 'Books, stationery and learning material'],
  ['Toys', 'Toys, games and collectibles'],
  ['Groceries', 'Packaged food and household essentials'],
  ['Watches', 'Watches and wearable accessories'],
  ['Automotive', 'Automotive tools and accessories'],
  ['Garden', 'Garden and outdoor living'],
  ['Office', 'Office supplies and work essentials'],
]

export const indianCities = [
  ['Bengaluru', 'Karnataka'], ['Mysuru', 'Karnataka'], ['Mangaluru', 'Karnataka'],
  ['Pune', 'Maharashtra'], ['Mumbai', 'Maharashtra'], ['Nagpur', 'Maharashtra'],
  ['Hyderabad', 'Telangana'], ['Chennai', 'Tamil Nadu'], ['Coimbatore', 'Tamil Nadu'],
  ['Kochi', 'Kerala'], ['Thiruvananthapuram', 'Kerala'], ['New Delhi', 'Delhi'],
  ['Jaipur', 'Rajasthan'], ['Ahmedabad', 'Gujarat'], ['Kolkata', 'West Bengal'],
  ['Bhubaneswar', 'Odisha'], ['Indore', 'Madhya Pradesh'], ['Lucknow', 'Uttar Pradesh'],
]

export const orderStatusWeights = [
  ['pending', 5], ['confirmed', 8], ['processing', 12], ['packed', 9],
  ['shipped', 20], ['delivered', 35], ['cancelled', 8], ['refunded', 3],
]

export const paymentMethods = ['card', 'upi', 'netbanking', 'wallet', 'cod']

export const carriers = ['Blue Dart', 'Delhivery', 'DTDC', 'Ecom Express', 'Xpressbees', 'India Post']

export const providers = ['razorpay', 'stripe', 'cashfree', 'payu']

export const round = (value) => Number(value.toFixed(2))

export const slugify = (value) => value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export const pick = (items) => faker.helpers.arrayElement(items)

export const pickMany = (items, minimum, maximum) => faker.helpers.arrayElements(items, faker.number.int({ min: minimum, max: Math.min(maximum, items.length) }))

export const chance = (percent) => faker.number.int({ min: 1, max: 100 }) <= percent

export const money = (min, max) => round(faker.number.float({ min, max, fractionDigits: 2 }))

export const pastDate = (days) => faker.date.between({ from: new Date(Date.now() - days * 86400000), to: new Date() })

export function weighted(items) {
  const total = items.reduce((sum, [, weight]) => sum + weight, 0)
  let value = faker.number.int({ min: 1, max: total })
  for (const [name, weight] of items) {
    value -= weight
    if (value <= 0) return name
  }
  return items[0][0]
}

export function buildInsert(table, columns, rows, returning = '') {
  if (!rows.length) return null
  const values = []
  const tuples = rows.map((row, rowIndex) => {
    const placeholders = row.map((value, columnIndex) => {
      values.push(value)
      return `$${rowIndex * columns.length + columnIndex + 1}`
    })
    return `(${placeholders.join(', ')})`
  })
  return {
    text: `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${tuples.join(', ')}${returning ? ` RETURNING ${returning}` : ''}`,
    values,
  }
}

export async function insertRows(client, table, columns, rows, batchSize = 500) {
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const statement = buildInsert(table, columns, rows.slice(offset, offset + batchSize))
    await client.query(statement.text, statement.values)
  }
}

export async function insertReturning(client, table, columns, rows, returning = 'id', batchSize = 500) {
  const results = []
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const statement = buildInsert(table, columns, rows.slice(offset, offset + batchSize), returning)
    const result = await client.query(statement.text, statement.values)
    results.push(...result.rows)
  }
  return results
}

export function buildValues(rows, types) {
  const values = []
  const tuples = rows.map((row, rowIndex) => {
    const placeholders = row.map((value, columnIndex) => {
      values.push(value)
      return `$${rowIndex * row.length + columnIndex + 1}::${types[columnIndex]}`
    })
    return `(${placeholders.join(', ')})`
  })
  return { values, tuples: tuples.join(', ') }
}
