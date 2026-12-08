import { Router } from 'express'
import * as db from '../db.js'
import { asyncRoute, httpError, integer } from '../lib/http.js'
import { pageOptions, sendPage } from '../lib/pagination.js'
import { withSpan } from '../telemetry/tracing.js'

const router = Router()

router.get('/api/overview', asyncRoute(async (_req, res) => withSpan('app.overview', { 'app.operation': 'commerce_overview' }, async () => {
  const [orders, revenue, customers, products, lowStock, recent] = await Promise.all([
    db.query(`SELECT status, COUNT(*)::bigint AS count FROM orders GROUP BY status`),
    db.query(`SELECT COUNT(*)::bigint AS orders, COALESCE(SUM(grand_total),0)::numeric(14,2) AS revenue, COALESCE(AVG(grand_total),0)::numeric(14,2) AS average_order_value FROM orders WHERE status NOT IN ('cancelled','refunded')`),
    db.query('SELECT COUNT(*)::bigint AS count FROM customers WHERE status = $1', ['active']),
    db.query('SELECT COUNT(*)::bigint AS count FROM products WHERE is_active = TRUE'),
    db.query(`SELECT p.id,p.sku,p.title,p.stock,c.name AS category FROM products p JOIN categories c ON c.id=p.category_id WHERE p.is_active AND p.stock <= p.low_stock_threshold ORDER BY p.stock ASC LIMIT 8`),
    db.query(`SELECT o.id,o.order_number,o.status,o.grand_total,o.placed_at,c.first_name,c.last_name FROM orders o JOIN customers c ON c.id=o.customer_id ORDER BY o.placed_at DESC LIMIT 10`),
  ])
  const statusCounts = Object.fromEntries(orders.rows.map((row) => [row.status, Number(row.count)]))
  res.json({
    orders: statusCounts,
    revenue: revenue.rows[0],
    customers: Number(customers.rows[0].count),
    products: Number(products.rows[0].count),
    low_stock: lowStock.rows,
    recent_orders: recent.rows,
  })
})))

router.get('/api/categories', asyncRoute(async (_req, res) => {
  const result = await db.query(`SELECT c.id,c.name,c.slug,c.description,COUNT(p.id)::bigint AS product_count FROM categories c LEFT JOIN products p ON p.category_id=c.id AND p.is_active GROUP BY c.id ORDER BY c.name`)
  res.json({ data: result.rows })
}))

router.get('/api/brands', asyncRoute(async (req, res) => {
  const { page, limit } = pageOptions(req, 100)
  const [items, count] = await Promise.all([
    db.query(`SELECT b.id,b.name,b.slug,COUNT(p.id)::bigint AS product_count FROM brands b LEFT JOIN products p ON p.brand_id=b.id AND p.is_active GROUP BY b.id ORDER BY b.name LIMIT $1 OFFSET $2`, [limit, (page - 1) * limit]),
    db.query('SELECT COUNT(*)::bigint AS count FROM brands'),
  ])
  sendPage(res, items.rows, count.rows[0].count, page, limit)
}))

router.get('/api/products', asyncRoute(async (req, res) => {
  const { page, limit } = pageOptions(req, 100)
  const category = String(req.query.category || '').trim()
  const brand = String(req.query.brand || '').trim()
  const search = String(req.query.q || '').trim().slice(0, 100)
  const sort = String(req.query.sort || 'newest')
  const minPrice = req.query.min_price == null ? null : Number(req.query.min_price)
  const maxPrice = req.query.max_price == null ? null : Number(req.query.max_price)
  const inStock = req.query.in_stock === 'true'
  const minStock = req.query.min_stock == null ? null : Number(req.query.min_stock)
  if (minStock !== null && (!Number.isInteger(minStock) || minStock < 0)) throw httpError(400, 'min_stock must be a non-negative integer.', 'INVALID_STOCK_FILTER')
  if (minPrice !== null && (!Number.isFinite(minPrice) || minPrice < 0)) throw httpError(400, 'min_price must be a non-negative number.', 'INVALID_PRICE_FILTER')
  if (maxPrice !== null && (!Number.isFinite(maxPrice) || maxPrice < 0)) throw httpError(400, 'max_price must be a non-negative number.', 'INVALID_PRICE_FILTER')
  const sortSQL = {
    newest: 'p.created_at DESC', price_asc: 'p.unit_price ASC', price_desc: 'p.unit_price DESC',
    rating: 'p.rating DESC', popular: 'p.review_count DESC, p.rating DESC',
  }[sort]
  if (!sortSQL) throw httpError(400, 'Unsupported product sort.', 'INVALID_SORT')
  const params = [category || null, brand || null, search || null, minPrice, maxPrice, inStock, minStock, limit, (page - 1) * limit]
  const where = `p.is_active = TRUE
    AND ($1::text IS NULL OR c.slug = $1)
    AND ($2::text IS NULL OR b.slug = $2)
    AND ($3::text IS NULL OR p.search_document @@ plainto_tsquery('english', $3) OR p.title ILIKE '%' || $3 || '%')
    AND ($4::numeric IS NULL OR p.unit_price >= $4)
    AND ($5::numeric IS NULL OR p.unit_price <= $5)
    AND ($6::boolean = FALSE OR p.stock > 0)
    AND ($7::integer IS NULL OR p.stock >= $7)`
  const [items, count] = await Promise.all([
    db.query(`SELECT p.id,p.sku,p.slug,p.title,p.description,p.unit_price,p.compare_at_price,p.currency,p.rating,p.review_count,p.stock,c.name AS category,c.slug AS category_slug,b.name AS brand FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id WHERE ${where} ORDER BY ${sortSQL} LIMIT $8 OFFSET $9`, params),
    db.query(`SELECT COUNT(*)::bigint AS count FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id WHERE ${where}`, params.slice(0, 7)),
  ])
  sendPage(res, items.rows, count.rows[0].count, page, limit)
}))

router.get('/api/products/:id', asyncRoute(async (req, res) => withSpan('app.product_detail', { 'app.operation': 'product_detail' }, async () => {
  const id = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  if (!id) throw httpError(400, 'Product ID must be a positive integer.', 'INVALID_PRODUCT_ID')
  const [product, reviews, related] = await Promise.all([
    db.query(`SELECT p.*,c.name AS category,c.slug AS category_slug,b.name AS brand FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id WHERE p.id=$1 AND p.is_active=TRUE`, [id]),
    db.query(`SELECT r.id,r.rating,r.title,r.body,r.is_verified_purchase,r.created_at,cu.first_name,cu.last_name FROM reviews r JOIN customers cu ON cu.id=r.customer_id WHERE r.product_id=$1 AND r.status='published' ORDER BY r.created_at DESC LIMIT 10`, [id]),
    db.query(`SELECT p2.id,p2.title,p2.unit_price,p2.rating,p2.stock FROM products p JOIN products p2 ON p2.category_id=p.category_id AND p2.id<>p.id AND p2.is_active WHERE p.id=$1 ORDER BY p2.rating DESC LIMIT 6`, [id]),
  ])
  if (!product.rowCount) throw httpError(404, 'Product not found.', 'PRODUCT_NOT_FOUND')
  res.json({ ...product.rows[0], reviews: reviews.rows, related: related.rows })
})))

router.get('/api/search', asyncRoute(async (req, res) => {
  const query = String(req.query.q || '').trim().slice(0, 100)
  if (query.length < 2) throw httpError(400, 'Search query must contain at least two characters.', 'SEARCH_TOO_SHORT')
  const { page, limit } = pageOptions(req, 50)
  const result = await db.query(`
    SELECT p.id,p.title,p.sku,p.unit_price,p.rating,p.stock,c.name AS category,b.name AS brand,
      ts_rank(p.search_document, plainto_tsquery('english',$1)) AS relevance
    FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id
    WHERE p.is_active AND (p.search_document @@ plainto_tsquery('english',$1) OR p.title ILIKE '%' || $1 || '%')
    ORDER BY relevance DESC,p.review_count DESC LIMIT $2 OFFSET $3
  `, [query, limit, (page - 1) * limit])
  res.json({ query, data: result.rows, page, limit })
}))

export default router
