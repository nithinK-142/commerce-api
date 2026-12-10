import { Router } from 'express'
import crypto from 'node:crypto'
import config from '../config.js'
import * as db from '../db.js'
import { asyncRoute, httpError, integer } from '../lib/http.js'
import { createRateLimiter } from '../lib/rate-limit.js'
import { withSpan } from '../telemetry/tracing.js'

const limitSimulationRequests = createRateLimiter({ windowMs: 10_000, maximum: 5 })
const router = Router()

router.get('/api/simulate/slow', asyncRoute(async (req, res) => withSpan('app.simulate_slow_operation', { 'app.operation': 'slow_operation' }, async (span) => {
  const stage = String(req.query.stage || 'processing')
  const delay = integer(req.query.ms, 700, 25, 5000)
  span.setAttribute('simulation.stage', stage)
  span.setAttribute('simulation.delay_ms', delay)
  if (stage === 'database') await db.query('SELECT pg_sleep($1)', [delay / 1000])
  else if (stage === 'processing') {
    await withSpan('app.cpu_transform', { 'app.processing.type': 'hash' }, async () => {
      await new Promise((resolve, reject) => crypto.pbkdf2('commerce-test', crypto.randomBytes(16), 12000, 32, 'sha256', (error) => error ? reject(error) : resolve()))
      await new Promise((resolve) => setTimeout(resolve, delay))
    })
  } else if (stage === 'upstream') await new Promise((resolve) => setTimeout(resolve, delay))
  else throw httpError(400, 'stage must be database, processing or upstream.', 'INVALID_SIMULATION_STAGE')
  res.json({ stage, delay_ms: delay, completed: true })
})))

router.get('/api/simulate/redirect', (_req, res) => {
  res.redirect(302, '/api/overview')
})

router.get('/api/simulate/cache', (req, res) => {
  const etag = '"commerce-cache-v1"'
  res.set('ETag', etag).set('Cache-Control', 'private, max-age=0, must-revalidate')
  if (req.get('If-None-Match') === etag) return res.status(304).end()
  res.json({ version: 1, cached: true })
})

router.get('/api/simulate/protected', (req, res, next) => {
  const authorization = req.get('Authorization')
  if (!authorization) {
    return next(Object.assign(httpError(401, 'Bearer token required.', 'AUTHENTICATION_REQUIRED'), {
      headers: { 'WWW-Authenticate': 'Bearer' },
    }))
  }
  if (authorization !== `Bearer ${config.simulationToken}`) {
    return next(httpError(403, 'Bearer token is invalid.', 'ACCESS_DENIED'))
  }
  res.json({ authorized: true })
})

router.get('/api/simulate/throttle', limitSimulationRequests, (_req, res) => {
  res.json({ accepted: true })
})

router.get('/api/simulate/failure', asyncRoute(async (req, _res) => {
  const mode = String(req.query.mode || 'provider')
  await withSpan('app.simulate_failure', { 'simulation.mode': mode }, async () => {
    switch (mode) {
      case 'bad-request': throw httpError(400, 'Simulated bad request.', 'SIMULATED_BAD_REQUEST')
      case 'not-found': throw httpError(404, 'Simulated resource not found.', 'SIMULATED_NOT_FOUND')
      case 'conflict': throw httpError(409, 'Simulated state conflict.', 'SIMULATED_CONFLICT')
      case 'validation': throw httpError(422, 'Simulated business validation failure.', 'SIMULATED_VALIDATION')
      case 'database': await db.query('SELECT * FROM table_that_does_not_exist_for_test'); break
      case 'internal': throw new Error('Simulated internal server failure.')
      case 'bad-gateway': throw httpError(502, 'Simulated upstream gateway failure.', 'UPSTREAM_BAD_GATEWAY')
      case 'provider': throw httpError(503, 'Simulated payment provider unavailable.', 'PAYMENT_PROVIDER_UNAVAILABLE')
      case 'timeout': throw httpError(504, 'Simulated upstream timeout.', 'UPSTREAM_TIMEOUT')
      default: throw httpError(400, 'mode must be bad-request, not-found, conflict, validation, database, internal, bad-gateway, provider or timeout.', 'INVALID_SIMULATION_MODE')
    }
  })
}))

export default router
