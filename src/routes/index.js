import health from './health.js'
import catalog from './catalog.js'
import customers from './customers.js'
import carts from './carts.js'
import orders from './orders.js'
import payments from './payments.js'
import shipments from './shipments.js'
import inventory from './inventory.js'
import reports from './reports.js'
import webhooks from './webhooks.js'
import simulation from './simulation.js'

export function registerRoutes(app) {
  app.use(
    health,
    catalog,
    customers,
    carts,
    orders,
    payments,
    shipments,
    inventory,
    reports,
    webhooks,
    simulation,
  )
}
