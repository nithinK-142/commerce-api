import logger from '../telemetry/logger.js'
import { normalizeError } from '../lib/http.js'
import { traceID } from '../telemetry/trace-context.js'

export function notFound(_req, res) {
  res.status(404).json({ error: 'Route not found.', code: 'ROUTE_NOT_FOUND' })
}

export function errorHandler(rawError, req, res, _next) {
  const error = normalizeError(rawError)
  const status = Number.isInteger(error.status) ? error.status : 500
  const context = {
    method: req.method,
    path: req.route?.path || req.path,
    status_code: status,
    error_code: error.code || 'INTERNAL_ERROR',
    trace_id: traceID(),
  }

  if (status >= 500) logger.error('Request failed', { ...context, error: error.message, stack: error.stack })
  else logger.warn('Request rejected', { ...context, error: error.message })

  if (res.headersSent) return res.end()
  for (const [name, value] of Object.entries(error.headers || {})) res.set(name, value)

  const message = status >= 500 && ![502, 503, 504].includes(status)
    ? 'Internal server error.'
    : error.message

  res.status(status).json({ error: message, code: context.error_code, trace_id: context.trace_id })
}
