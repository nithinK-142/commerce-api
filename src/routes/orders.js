import { Router } from 'express'
import * as db from '../db.js'
import { asyncRoute, httpError, integer } from '../lib/http.js'
import { pageOptions, sendPage } from '../lib/pagination.js'
import { checkout } from '../services/checkout.js'
import { orderStatuses, paymentStatuses, transitions } from '../domain/constants.js'
import { withSpan } from '../telemetry/tracing.js'
import logger from '../telemetry/logger.js'

const router = Router()

router.get('/api/orders', asyncRoute(async (req, res) => {
  const { page, limit } = pageOptions(req, 100)
  const status = String(req.query.status || '').trim()
  const paymentStatus = String(req.query.payment_status || '').trim()
  const query = String(req.query.q || '').trim().slice(0, 80)
  const from = req.query.from ? new Date(req.query.from) : null
  const to = req.query.to ? new Date(req.query.to) : null
  if (status && !orderStatuses.includes(status)) throw httpError(400, 'Unsupported order status.', 'INVALID_ORDER_STATUS')
  if (paymentStatus && !paymentStatuses.includes(paymentStatus)) throw httpError(400, 'Unsupported payment status.', 'INVALID_PAYMENT_STATUS')
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) throw httpError(400, 'Invalid date filter.', 'INVALID_DATE_FILTER')
  const filters = [status || null, paymentStatus || null, query || null, from, to]
  const where = `($1::text IS NULL OR o.status=$1)
    AND ($2::text IS NULL OR o.payment_status=$2)
    AND ($3::text IS NULL OR o.order_number ILIKE '%' || $3 || '%' OR cu.email ILIKE '%' || $3 || '%' OR cu.last_name ILIKE '%' || $3 || '%')
    AND ($4::timestamptz IS NULL OR o.placed_at >= $4)
    AND ($5::timestamptz IS NULL OR o.placed_at <= $5)`
  const [items, count] = await Promise.all([
    db.query(`SELECT o.id,o.order_number,o.status,o.payment_status,o.fulfillment_status,o.grand_total,o.currency,o.placed_at,cu.id AS customer_id,cu.first_name,cu.last_name,cu.email FROM orders o JOIN customers cu ON cu.id=o.customer_id WHERE ${where} ORDER BY o.placed_at DESC LIMIT $6 OFFSET $7`, [...filters, limit, (page - 1) * limit]),
    db.query(`SELECT COUNT(*)::bigint AS count FROM orders o JOIN customers cu ON cu.id=o.customer_id WHERE ${where}`, filters),
  ])
  sendPage(res, items.rows, count.rows[0].count, page, limit)
}))

router.get('/api/orders/:id', asyncRoute(async (req, res) => withSpan('app.order_detail', { 'app.operation': 'order_detail' }, async () => {
  const id = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  if (!id) throw httpError(400, 'Order ID must be a positive integer.', 'INVALID_ORDER_ID')
  const result = await db.query(`
    SELECT o.*,jsonb_build_object('id',cu.id,'name',cu.first_name || ' ' || cu.last_name,'email',cu.email) AS customer,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('product_id',oi.product_id,'sku',oi.sku,'title',oi.product_title,'quantity',oi.quantity,'unit_price',oi.unit_price,'line_total',oi.line_total) ORDER BY oi.id) FROM order_items oi WHERE oi.order_id=o.id),'[]'::jsonb) AS items,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',p.id,'payment_number',p.payment_number,'provider',p.provider,'method',p.method,'status',p.status,'amount',p.amount,'created_at',p.created_at) ORDER BY p.created_at DESC) FROM payments p WHERE p.order_id=o.id),'[]'::jsonb) AS payments,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',s.id,'shipment_number',s.shipment_number,'carrier',s.carrier,'tracking_number',s.tracking_number,'status',s.status,'estimated_delivery',s.estimated_delivery) ORDER BY s.created_at DESC) FROM shipments s WHERE s.order_id=o.id),'[]'::jsonb) AS shipments
    FROM orders o JOIN customers cu ON cu.id=o.customer_id WHERE o.id=$1
  `, [id])
  if (!result.rowCount) throw httpError(404, 'Order not found.', 'ORDER_NOT_FOUND')
  res.json(result.rows[0])
})))

router.post('/api/orders', asyncRoute(async (req, res) => {
  const order = await db.transaction((client) => checkout(client, {
    customerID: req.body?.customer_id,
    addressID: req.body?.address_id,
    items: req.body?.items,
    couponCode: req.body?.coupon_code,
    method: req.body?.payment_method || 'upi',
    source: req.body?.source || 'api',
  }), 'commerce.order_create')
  res.status(201).json(order)
}))

router.patch('/api/orders/:id/status', asyncRoute(async (req, res) => {
  const id = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  const nextStatus = String(req.body?.status || '')
  if (!id || !orderStatuses.includes(nextStatus)) throw httpError(400, 'Valid order ID and status are required.', 'INVALID_ORDER_STATUS')
  const order = await db.transaction(async (client) => {
    const current = await client.query('SELECT id,status,payment_status,fulfillment_status FROM orders WHERE id=$1 FOR UPDATE', [id])
    if (!current.rowCount) throw httpError(404, 'Order not found.', 'ORDER_NOT_FOUND')
    const previous = current.rows[0]
    if (!transitions[previous.status]?.includes(nextStatus)) throw httpError(409, `Cannot move an order from ${previous.status} to ${nextStatus}.`, 'INVALID_STATUS_TRANSITION')
    const paymentStatus = nextStatus === 'refunded' ? 'refunded' : previous.payment_status
    const fulfillmentStatus = nextStatus === 'delivered' ? 'fulfilled' : previous.fulfillment_status
    const updated = await client.query('UPDATE orders SET status=$1,payment_status=$2,fulfillment_status=$3,updated_at=NOW() WHERE id=$4 RETURNING id,order_number,status,payment_status,fulfillment_status,updated_at', [nextStatus, paymentStatus, fulfillmentStatus, id])
    if (nextStatus === 'shipped' || nextStatus === 'delivered') {
      const shipmentStatus = nextStatus === 'delivered' ? 'delivered' : 'in_transit'
      const shipments = await client.query(`UPDATE shipments SET status=$1,shipped_at=COALESCE(shipped_at,NOW()),delivered_at=CASE WHEN $1='delivered' THEN NOW() ELSE delivered_at END,updated_at=NOW() WHERE order_id=$2 RETURNING id`, [shipmentStatus, id])
      for (const shipment of shipments.rows) {
        await client.query('INSERT INTO shipment_events (shipment_id,status,location,description) VALUES ($1,$2,$3,$4)', [shipment.id, shipmentStatus, 'Sentinel test warehouse', nextStatus === 'delivered' ? 'Shipment marked delivered' : 'Shipment handed to carrier'])
      }
    }
    if (nextStatus === 'refunded') {
      await client.query(`UPDATE payments SET status='refunded',refunded_amount=amount,updated_at=NOW() WHERE order_id=$1 AND status IN ('captured','partially_refunded')`, [id])
    }
    await client.query(`INSERT INTO webhook_events (event_key,event_type,source,payload,status) VALUES ($1,$2,'commerce-api',$3::jsonb,'pending') ON CONFLICT (event_key) DO NOTHING`, [`order.status:${id}:${nextStatus}`, 'order.status_changed', JSON.stringify({ order_id: id, previous_status: previous.status, status: nextStatus })])
    return updated.rows[0]
  }, 'commerce.order_status_transition')
  logger.info('Order status changed', { order_id: id, status: nextStatus })
  res.json(order)
}))

export default router
