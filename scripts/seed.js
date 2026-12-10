import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { faker } from '@faker-js/faker'
import config from '../src/config.js'
import * as db from '../src/db.js'
import { runMigrations } from './migrate.js'
import { profiles } from './seed/helpers.js'
import { seedCustomersAndCatalog } from './seed/catalog.js'
import { seedOrders } from './seed/orders.js'
import { seedCarts, seedReviews, resetData, syncSequences, currentCounts } from './seed/related.js'

export async function seed() {
  const profile = profiles[config.seedProfile]
  if (!profile) throw new Error(`Unknown SEED_PROFILE "${config.seedProfile}". Use small, standard, or large.`)

  const sizes = {
    customers: config.seedCustomers || profile.customers,
    products: config.seedProducts || profile.products,
    orders: config.seedOrders || profile.orders,
    reviewsPerProduct: config.seedReviewsPerProduct,
  }
  sizes.carts = Math.max(100, Math.floor(sizes.customers * 0.35))
  faker.seed(config.seed)
  await runMigrations()

  await db.transaction(async (client) => {
    const counts = await currentCounts(client)
    const populated = Number(counts.customers) + Number(counts.products) + Number(counts.orders) > 0

    if (process.argv.includes('--reset')) {
      await resetData(client)
    } else if (populated) {
      throw new Error(`Schema already contains data (${counts.customers} customers, ${counts.products} products, ${counts.orders} orders). Run "pnpm db:reset" to reseed ${config.databaseSchema}.`)
    }

    const context = await seedCustomersAndCatalog(client, sizes)
    await seedOrders(client, context, sizes.orders)
    await seedCarts(client, sizes.customers, context.products, sizes.carts)
    await seedReviews(client, context.products, sizes.customers, sizes.reviewsPerProduct)
    await client.query('UPDATE coupons c SET usage_count = (SELECT COUNT(*) FROM coupon_redemptions r WHERE r.coupon_id = c.id)')
    await syncSequences(client)
  }, 'seed.synthetic_commerce_data')

  console.log(`Seed complete: ${sizes.customers.toLocaleString()} customers, ${sizes.products.toLocaleString()} products, ${sizes.orders.toLocaleString()} orders, ${sizes.carts.toLocaleString()} carts.`)
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  seed()
    .catch((error) => {
      console.error('Seed failed:', error.message)
      process.exitCode = 1
    })
    .finally(() => db.close())
}
