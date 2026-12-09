import { Router } from 'express'
import crypto from 'node:crypto'
import * as db from '../db.js'
import { asyncRoute, httpError, integer } from '../lib/http.js'
import { pageOptions, sendPage } from '../lib/pagination.js'
import logger from '../telemetry/logger.js'

const router = Router()

router.post('/api/webhooks', asyncRoute(async (req, res) => {
  const eventType = String(req.body?.event_type || '').trim()
  const payload = req.body?.payload
  if (!eventType || eventType.length > 120 || !payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw httpError(400, 'event_type and an object payload are required.', 'INVALID_WEBHOOK')
  }
  const eventKey = String(req.body?.event_key || `test:${crypto.randomUUID()}`).slice(0, 200)
  const source = String(req.body?.source || 'test-client').slice(0, 100)
  const result = await db.query(`
    INSERT INTO webhook_events (event_key,event_type,source,payload,status)
    VALUES ($1,$2,$3,$4::jsonb,'pending')
    RETURNING id,event_key,event_type,source,status,attempts,created_at
  `, [eventKey, eventType, source, JSON.stringify(payload)])
  logger.info('Webhook accepted', { webhook_id: result.rows[0].id, event_type: eventType })
  res.status(202).json(result.rows[0])
}))

router.get('/api/webhooks', asyncRoute(async (req, res) => {
  const { page, limit } = pageOptions(req, 100)
  const status = String(req.query.status || '').trim()
  const result = await db.query(`SELECT id,event_key,event_type,source,status,attempts,last_error,created_at,processed_at FROM webhook_events WHERE ($1::text IS NULL OR status=$1) ORDER BY created_at DESC LIMIT $2 OFFSET $3`, [status || null, limit, (page - 1) * limit])
  const count = await db.query('SELECT COUNT(*)::bigint AS count FROM webhook_events WHERE ($1::text IS NULL OR status=$1)', [status || null])
  sendPage(res, result.rows, count.rows[0].count, page, limit)
}))

router.post('/api/webhooks/:id/replay', asyncRoute(async (req, res) => {
  const id = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  const result = await db.query(`UPDATE webhook_events SET status='pending',attempts=attempts+1,last_error=NULL WHERE id=$1 AND status IN ('failed','pending') RETURNING id,event_key,event_type,status,attempts`, [id])
  if (!result.rowCount) throw httpError(404, 'Replayable webhook event not found.', 'WEBHOOK_NOT_REPLAYABLE')
  logger.info('Webhook replay queued', { webhook_id: id })
  res.status(202).json(result.rows[0])
}))

export default router
