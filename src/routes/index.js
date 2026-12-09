import health from './health.js'
import catalog from './catalog.js'
import customers from './customers.js'
import carts from './carts.js'
import orders from './orders.js'
import payments from './payments.js'

export function registerRoutes(app) {
  app.use(
    health,
    catalog,
    customers,
    carts,
    orders,
    payments,
  )
}
