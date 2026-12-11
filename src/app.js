import express from 'express'
import config from './config.js'
import { httpError, methodNotAllowed } from './lib/http.js'
import { allowedMethods } from './routes/methods.js'
import { registerRoutes } from './routes/index.js'
import { requestMetrics } from './middleware/request-metrics.js'
import { errorHandler, notFound } from './middleware/error-handler.js'

const app = express()
const apiPath = /^\/(?:api(?:\/.*)?|health)$/

app.disable('x-powered-by')
app.use(requestMetrics)
app.use(express.json({ limit: '512kb' }))
app.use((req, _res, next) => {
  const hasBody = Number(req.headers['content-length'] || 0) > 0 || Boolean(req.headers['transfer-encoding'])
  const acceptsJSONBody = ['POST', 'PUT', 'PATCH'].includes(req.method)
  if (req.path.startsWith('/api/') && acceptsJSONBody && hasBody && !req.is('application/json')) {
    return next(httpError(415, 'Content-Type must be application/json.', 'UNSUPPORTED_MEDIA_TYPE'))
  }
  next()
})
app.use('/api/simulate', (_req, _res, next) => {
  if (config.nodeEnv === 'production') return next(httpError(404, 'Route not found.', 'ROUTE_NOT_FOUND'))
  next()
})
app.options(apiPath, (req, res, next) => {
  const methods = allowedMethods(req.path)
  if (!methods) return next()
  res.set('Allow', [...methods, 'OPTIONS'].join(', ')).status(204).end()
})
registerRoutes(app)
app.all(apiPath, (req, res, next) => {
  const methods = allowedMethods(req.path)
  if (!methods) return next()
  methodNotAllowed(methods)(req, res)
})
app.use(notFound)
app.use(errorHandler)

export default app
