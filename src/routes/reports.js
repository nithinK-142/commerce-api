import { Router } from 'express'
import * as db from '../db.js'
import { asyncRoute, integer } from '../lib/http.js'
import { withSpan } from '../telemetry/tracing.js'

const router = Router()

router.get('/api/reports/sales', asyncRoute(async (req, res) => withSpan('app.sales_report', { 'app.operation': 'sales_report' }, async () => {
  const days = integer(req.query.days, 30, 1, 365)
  const [daily, categories, topProducts] = await Promise.all([
    db.query(`SELECT DATE(placed_at) AS day,COUNT(*)::bigint AS orders,SUM(grand_total)::numeric(14,2) AS revenue,AVG(grand_total)::numeric(14,2) AS average_order_value FROM orders WHERE placed_at >= NOW() - ($1::integer * INTERVAL '1 day') AND status NOT IN ('cancelled','refunded') GROUP BY DATE(placed_at) ORDER BY day`, [days]),
    db.query(`SELECT c.name,COUNT(DISTINCT o.id)::bigint AS orders,SUM(oi.line_total)::numeric(14,2) AS revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id JOIN products p ON p.id=oi.product_id JOIN categories c ON c.id=p.category_id WHERE o.placed_at >= NOW() - ($1::integer * INTERVAL '1 day') AND o.status NOT IN ('cancelled','refunded') GROUP BY c.id ORDER BY revenue DESC LIMIT 12`, [days]),
    db.query(`SELECT p.id,p.title,p.sku,SUM(oi.quantity)::bigint AS units,SUM(oi.line_total)::numeric(14,2) AS revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id JOIN products p ON p.id=oi.product_id WHERE o.placed_at >= NOW() - ($1::integer * INTERVAL '1 day') AND o.status NOT IN ('cancelled','refunded') GROUP BY p.id ORDER BY revenue DESC LIMIT 10`, [days]),
  ])
  res.json({ days, daily: daily.rows, categories: categories.rows, top_products: topProducts.rows })
})))

router.get('/api/reports/funnel', asyncRoute(async (req, res) => {
  const days = integer(req.query.days, 30, 1, 365)
  const [carts, orders, payments] = await Promise.all([
    db.query(`SELECT status,COUNT(*)::bigint AS count FROM carts WHERE created_at >= NOW() - ($1::integer * INTERVAL '1 day') GROUP BY status`, [days]),
    db.query(`SELECT status,COUNT(*)::bigint AS count FROM orders WHERE placed_at >= NOW() - ($1::integer * INTERVAL '1 day') GROUP BY status`, [days]),
    db.query(`SELECT status,COUNT(*)::bigint AS count,SUM(amount)::numeric(14,2) AS amount FROM payments WHERE created_at >= NOW() - ($1::integer * INTERVAL '1 day') GROUP BY status`, [days]),
  ])
  res.json({ days, carts: carts.rows, orders: orders.rows, payments: payments.rows })
}))

export default router
