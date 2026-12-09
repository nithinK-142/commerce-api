import health from './health.js'
import catalog from './catalog.js'
import customers from './customers.js'
import carts from './carts.js'

export function registerRoutes(app) {
  app.use(
    health,
    catalog,
    customers,
    carts,
  )
}
