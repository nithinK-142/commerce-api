import { faker } from '@faker-js/faker'
import { categories, indianCities, slugify, pick, chance, money, pastDate, round, insertRows } from './helpers.js'

export function makeCustomers(count) {
  const customers = []
  const addresses = []
  const defaults = new Map()
  let addressID = 1

  for (let id = 1; id <= count; id += 1) {
    const firstName = faker.person.firstName()
    const lastName = faker.person.lastName()
    const email = `customer.${String(id).padStart(6, '0')}@example.test`
    const phone = `+91${faker.string.numeric(10)}`
    const createdAt = pastDate(540)
    customers.push([
      id, `CUS-${String(id).padStart(7, '0')}`, firstName, lastName, email, phone,
      faker.date.birthdate({ min: 18, max: 75, mode: 'age' }),
      chance(96) ? 'active' : chance(70) ? 'inactive' : 'blocked', chance(38), 0, 0, createdAt, createdAt,
    ])

    const addressCount = chance(24) ? 2 : 1
    let defaultAddressID = null
    for (let index = 0; index < addressCount; index += 1) {
      const [city, state] = pick(indianCities)
      const isDefault = index === 0
      if (isDefault) defaultAddressID = addressID
      addresses.push([
        addressID, id, isDefault ? 'Home' : 'Work', `${firstName} ${lastName}`, phone,
        faker.location.streetAddress(), chance(25) ? faker.location.secondaryAddress() : null,
        city, state, faker.string.numeric(6), 'IN', isDefault, isDefault, createdAt,
      ])
      addressID += 1
    }
    defaults.set(id, defaultAddressID)
  }
  return { customers, addresses, defaults }
}

export function makeBrands(count) {
  const brands = []
  const seen = new Set()
  for (let id = 1; id <= count; id += 1) {
    let name
    do { name = faker.company.name() } while (seen.has(name.toLowerCase()))
    seen.add(name.toLowerCase())
    brands.push([id, name, `${slugify(name)}-${id}`, faker.company.catchPhrase()])
  }
  return brands
}

export function makeProducts(count, brandCount) {
  const rows = []
  const products = []
  for (let id = 1; id <= count; id += 1) {
    const title = faker.commerce.productName()
    const price = money(4, 2200)
    const compareAt = chance(55) ? round(price * faker.number.float({ min: 1.05, max: 1.65, fractionDigits: 2 })) : null
    const categoryID = faker.number.int({ min: 1, max: categories.length })
    const brandID = faker.number.int({ min: 1, max: brandCount })
    const stock = chance(8) ? 0 : faker.number.int({ min: 1, max: 450 })
    const product = {
      id,
      sku: `SKU-${String(id).padStart(8, '0')}`,
      title: `${title} ${id}`,
      categoryID,
      brandID,
      price,
      stock,
    }
    products.push(product)
    rows.push([
      id, product.sku, `${slugify(title)}-${id}`, product.title,
      faker.commerce.productDescription(), categoryID, brandID, price, compareAt,
      round(price * faker.number.float({ min: 0.42, max: 0.78, fractionDigits: 2 })),
      'INR', faker.number.float({ min: 2.5, max: 5, fractionDigits: 2 }),
      faker.number.int({ min: 0, max: 900 }), stock, faker.number.int({ min: 4, max: 18 }),
      chance(96), JSON.stringify({
        color: faker.color.human(), material: faker.commerce.productMaterial(),
        warranty_months: pick([3, 6, 12, 18, 24]), weight_grams: faker.number.int({ min: 40, max: 12000 }),
        condition: 'new', tags: [faker.commerce.department().toLowerCase(), faker.commerce.productAdjective().toLowerCase()],
      }), pastDate(365), new Date(),
    ])
  }
  return { rows, products }
}

export function makeCoupons() {
  const rows = []
  const types = ['percentage', 'fixed']
  for (let id = 1; id <= 40; id += 1) {
    const type = pick(types)
    rows.push([
      id, `SAVE${String(id).padStart(2, '0')}${faker.string.alpha({ length: 3, casing: 'upper' })}`,
      faker.company.catchPhrase(), type, type === 'percentage' ? faker.number.int({ min: 5, max: 30 }) : money(100, 1500),
      money(0, 5000), chance(40) ? faker.number.int({ min: 100, max: 3000 }) : null,
      faker.number.int({ min: 0, max: 250 }), pastDate(120), chance(70) ? faker.date.soon({ days: 90 }) : null, chance(92),
    ])
  }
  return rows
}

export async function seedCustomersAndCatalog(client, sizes) {
  console.log(`Creating ${sizes.customers.toLocaleString()} customers, ${sizes.products.toLocaleString()} products and reference data...`)
  await insertRows(client, 'categories', ['id', 'name', 'slug', 'description'], categories.map(([name, description], index) => [index + 1, name, slugify(name), description]))
  const brandCount = Math.min(180, Math.max(40, Math.floor(sizes.products / 8)))
  const brands = makeBrands(brandCount)
  await insertRows(client, 'brands', ['id', 'name', 'slug', 'description'], brands)
  await insertRows(client, 'coupons', ['id', 'code', 'description', 'discount_type', 'discount_value', 'minimum_order_value', 'usage_limit', 'usage_count', 'starts_at', 'ends_at', 'is_active'], makeCoupons())

  const customerData = makeCustomers(sizes.customers)
  await insertRows(client, 'customers', ['id', 'customer_number', 'first_name', 'last_name', 'email', 'phone', 'date_of_birth', 'status', 'marketing_opt_in', 'lifetime_value', 'order_count', 'created_at', 'updated_at'], customerData.customers)
  await insertRows(client, 'addresses', ['id', 'customer_id', 'label', 'recipient', 'phone', 'address_line_1', 'address_line_2', 'city', 'state', 'postal_code', 'country_code', 'is_default_shipping', 'is_default_billing', 'created_at'], customerData.addresses)

  const productData = makeProducts(sizes.products, brandCount)
  await insertRows(client, 'products', ['id', 'sku', 'slug', 'title', 'description', 'category_id', 'brand_id', 'unit_price', 'compare_at_price', 'cost_price', 'currency', 'rating', 'review_count', 'stock', 'low_stock_threshold', 'is_active', 'attributes', 'created_at', 'updated_at'], productData.rows)
  return { customers: customerData.customers.length, products: productData.products, defaults: customerData.defaults }
}
