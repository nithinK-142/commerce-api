import { Router } from 'express'
import * as db from '../db.js'
import { asyncRoute, httpError, integer } from '../lib/http.js'
import { pageOptions, sendPage } from '../lib/pagination.js'
import logger from '../telemetry/logger.js'

const router = Router()

router.get('/api/shipments', asyncRoute(async (req, res) => {
  const { page, limit } = pageOptions(req, 100)
  const status = String(req.query.status || '').trim()
  const result = await db.query(`SELECT s.id,s.shipment_number,s.carrier,s.tracking_number,s.status,s.estimated_delivery,s.shipped_at,s.delivered_at,o.order_number,o.customer_id FROM shipments s JOIN orders o ON o.id=s.order_id WHERE ($1::text IS NULL OR s.status=$1) ORDER BY s.created_at DESC LIMIT $2 OFFSET $3`, [status || null, limit, (page - 1) * limit])
  const count = await db.query('SELECT COUNT(*)::bigint AS count FROM shipments WHERE ($1::text IS NULL OR status=$1)', [status || null])
  sendPage(res, result.rows, count.rows[0].count, page, limit)
}))

router.get('/api/shipments/:id', asyncRoute(async (req, res) => {
  const id = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  if (!id) throw httpError(400, 'Shipment ID must be a positive integer.', 'INVALID_SHIPMENT_ID')
  const [shipment, events] = await Promise.all([
    db.query(`SELECT s.*,o.order_number,o.customer_id FROM shipments s JOIN orders o ON o.id=s.order_id WHERE s.id=$1`, [id]),
    db.query('SELECT id,status,location,description,occurred_at FROM shipment_events WHERE shipment_id=$1 ORDER BY occurred_at DESC', [id]),
  ])
  if (!shipment.rowCount) throw httpError(404, 'Shipment not found.', 'SHIPMENT_NOT_FOUND')
  res.json({ ...shipment.rows[0], events: events.rows })
}))

router.patch('/api/shipments/:id/status', asyncRoute(async (req, res) => {
  const id = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  const nextStatus = String(req.body?.status || '')
  const allowed = ['picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'exception', 'returned']
  if (!id || !allowed.includes(nextStatus)) throw httpError(400, 'Unsupported shipment status.', 'INVALID_SHIPMENT_STATUS')
  const shipment = await db.transaction(async (client) => {
    const current = await client.query('SELECT id,order_id,status FROM shipments WHERE id=$1 FOR UPDATE', [id])
    if (!current.rowCount) throw httpError(404, 'Shipment not found.', 'SHIPMENT_NOT_FOUND')
    const updated = await client.query(`UPDATE shipments SET status=$1,shipped_at=CASE WHEN $1 IN ('picked_up','in_transit','out_for_delivery','delivered') THEN COALESCE(shipped_at,NOW()) ELSE shipped_at END,delivered_at=CASE WHEN $1='delivered' THEN NOW() ELSE delivered_at END,updated_at=NOW() WHERE id=$2 RETURNING id,shipment_number,order_id,carrier,tracking_number,status,shipped_at,delivered_at`, [nextStatus, id])
    await client.query('INSERT INTO shipment_events (shipment_id,status,location,description) VALUES ($1,$2,$3,$4)', [id, nextStatus, String(req.body?.location || 'Test distribution center').slice(0, 120), String(req.body?.description || `Shipment status changed to ${nextStatus}`).slice(0, 240)])
    if (nextStatus === 'delivered') await client.query("UPDATE orders SET status='delivered',fulfillment_status='fulfilled',updated_at=NOW() WHERE id=$1", [current.rows[0].order_id])
    if (nextStatus === 'returned') await client.query("UPDATE orders SET fulfillment_status='returned',updated_at=NOW() WHERE id=$1", [current.rows[0].order_id])
    return updated.rows[0]
  }, 'commerce.shipment_status_update')
  logger.info('Shipment status changed', { shipment_id: id, status: nextStatus })
  res.json(shipment)
}))

export default router
