import health from './health.js'
import catalog from './catalog.js'

export function registerRoutes(app) {
  app.use(
    health,
    catalog,
  )
}
