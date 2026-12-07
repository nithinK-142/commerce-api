import health from './health.js'

export function registerRoutes(app) {
  app.use(
    health,
  )
}
