import { Router } from 'express'
import * as db from '../db.js'
import { asyncRoute, httpError, integer } from '../lib/http.js'
import { pageOptions, sendPage } from '../lib/pagination.js'
import { inventoryAdjustments } from '../telemetry/metrics.js'
import logger from '../telemetry/logger.js'

const router = Router()

router.get('/api/inventory/:productID/movements', asyncRoute(async (req, res) => {
  const productID = integer(req.params.productID, 0, 1, Number.MAX_SAFE_INTEGER)
  if (!productID) throw httpError(400, 'Product ID must be a positive integer.', 'INVALID_PRODUCT_ID')
  const { page, limit } = pageOptions(req, 100)
  const [movements, product] = await Promise.all([
    db.query('SELECT id,movement_type,quantity_delta,reference_type,reference_id,notes,created_at FROM inventory_movements WHERE product_id=$1 ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3', [productID, limit, (page - 1) * limit]),
    db.query('SELECT id,sku,title,stock FROM products WHERE id=$1', [productID]),
  ])
  if (!product.rowCount) throw httpError(404, 'Product not found.', 'PRODUCT_NOT_FOUND')
  const count = await db.query('SELECT COUNT(*)::bigint AS count FROM inventory_movements WHERE product_id=$1', [productID])
  sendPage(res, movements.rows, count.rows[0].count, page, limit)
}))

router.get('/api/inventory', asyncRoute(async (req, res) => {
  const { page, limit } = pageOptions(req, 100)
  const lowStock = req.query.low_stock === 'true'
  const category = String(req.query.category || '').trim()
  const result = await db.query(`SELECT p.id,p.sku,p.title,p.stock,p.low_stock_threshold,p.unit_price,c.name AS category FROM products p JOIN categories c ON c.id=p.category_id WHERE p.is_active AND ($1::boolean=FALSE OR p.stock<=p.low_stock_threshold) AND ($2::text IS NULL OR c.slug=$2) ORDER BY p.stock ASC LIMIT $3 OFFSET $4`, [lowStock, category || null, limit, (page - 1) * limit])
  const count = await db.query(`SELECT COUNT(*)::bigint AS count FROM products p JOIN categories c ON c.id=p.category_id WHERE p.is_active AND ($1::boolean=FALSE OR p.stock<=p.low_stock_threshold) AND ($2::text IS NULL OR c.slug=$2)`, [lowStock, category || null])
  sendPage(res, result.rows, count.rows[0].count, page, limit)
}))

router.post('/api/inventory/:productID/adjust', asyncRoute(async (req, res) => {
  const productID = integer(req.params.productID, 0, 1, Number.MAX_SAFE_INTEGER)
  const delta = Number(req.body?.quantity_delta)
  const reason = String(req.body?.reason || 'manual adjustment').slice(0, 200)
  if (!productID || !Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 10000) throw httpError(400, 'quantity_delta must be a non-zero integer between -10000 and 10000.', 'INVALID_STOCK_ADJUSTMENT')
  const product = await db.transaction(async (client) => {
    const current = await client.query('SELECT id,sku,title,stock FROM products WHERE id=$1 FOR UPDATE', [productID])
    if (!current.rowCount) throw httpError(404, 'Product not found.', 'PRODUCT_NOT_FOUND')
    const stock = Number(current.rows[0].stock) + delta
    if (stock < 0) throw httpError(409, 'Stock cannot become negative.', 'INSUFFICIENT_STOCK')
    const updated = await client.query('UPDATE products SET stock=$1,updated_at=NOW() WHERE id=$2 RETURNING id,sku,title,stock', [stock, productID])
    await client.query(`INSERT INTO inventory_movements (product_id,movement_type,quantity_delta,reference_type,notes) VALUES ($1,'adjustment',$2,'manual',$3)`, [productID, delta, reason])
    return updated.rows[0]
  }, 'commerce.inventory_adjustment')
  inventoryAdjustments.add(1, { direction: delta > 0 ? 'increase' : 'decrease' })
  logger.info('Inventory adjusted', { product_id: productID, quantity_delta: delta, stock: product.stock, reason })
  res.json(product)
}))

export default router
