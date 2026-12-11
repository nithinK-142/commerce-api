import logger from '../telemetry/logger.js'
import { requestCounter, requestDuration } from '../telemetry/metrics.js'
import { traceID } from '../telemetry/trace-context.js'

export function requestMetrics(req, res, next) {
  const started = process.hrtime.bigint()

  res.on('finish', () => {
    const duration = Number(process.hrtime.bigint() - started) / 1e6
    const routePath = req.route?.path
    const route = typeof routePath === 'string' ? `${req.baseUrl}${routePath}` : req.path
    const attributes = { method: req.method, route, status_code: res.statusCode }

    requestCounter.add(1, attributes)
    requestDuration.record(duration, attributes)

    logger.info('HTTP request completed', {
      ...attributes,
      duration_ms: Number(duration.toFixed(2)),
      trace_id: traceID(),
    })
  })

  next()
}
