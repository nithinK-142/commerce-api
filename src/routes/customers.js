import { Router } from 'express'
import crypto from 'node:crypto'
import * as db from '../db.js'
import { asyncRoute, httpError, integer } from '../lib/http.js'
import { pageOptions, sendPage } from '../lib/pagination.js'
import logger from '../telemetry/logger.js'

const router = Router()

router.get('/api/customers', asyncRoute(async (req, res) => {
  const { page, limit } = pageOptions(req, 100)
  const search = String(req.query.q || '').trim().slice(0, 80)
  const status = String(req.query.status || '').trim()
  const result = await db.query(`
    SELECT c.id,c.customer_number,c.first_name,c.last_name,c.email,a.city,c.status,c.order_count,c.lifetime_value,c.created_at
    FROM customers c LEFT JOIN addresses a ON a.customer_id=c.id AND a.is_default_shipping=TRUE
    WHERE ($1::text IS NULL OR c.status=$1)
      AND ($2::text IS NULL OR c.email ILIKE '%' || $2 || '%' OR c.first_name ILIKE '%' || $2 || '%' OR c.last_name ILIKE '%' || $2 || '%')
    ORDER BY c.created_at DESC LIMIT $3 OFFSET $4
  `, [status || null, search || null, limit, (page - 1) * limit])
  const count = await db.query(`SELECT COUNT(*)::bigint AS count FROM customers c WHERE ($1::text IS NULL OR c.status=$1) AND ($2::text IS NULL OR c.email ILIKE '%' || $2 || '%' OR c.first_name ILIKE '%' || $2 || '%' OR c.last_name ILIKE '%' || $2 || '%')`, [status || null, search || null])
  sendPage(res, result.rows, count.rows[0].count, page, limit)
}))

router.post('/api/customers', asyncRoute(async (req, res) => {
  const { first_name: firstName, last_name: lastName, email, phone } = req.body || {}
  if (!firstName || !lastName || !email || !/^\S+@\S+\.\S+$/.test(email)) throw httpError(400, 'first_name, last_name and a valid email are required.', 'INVALID_CUSTOMER')
  const result = await db.query(`INSERT INTO customers (customer_number,first_name,last_name,email,phone) VALUES ($1,$2,$3,LOWER($4),$5) RETURNING id,customer_number,first_name,last_name,email,created_at`, [`CUS-${crypto.randomBytes(5).toString('hex').toUpperCase()}`, firstName, lastName, email, phone || null])
  logger.info('Customer created', { customer_id: result.rows[0].id })
  res.status(201).json(result.rows[0])
}))

router.get('/api/customers/:id', asyncRoute(async (req, res) => {
  const id = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  if (!id) throw httpError(400, 'Customer ID must be a positive integer.', 'INVALID_CUSTOMER_ID')
  const [customer, addresses, summary] = await Promise.all([
    db.query('SELECT id,customer_number,first_name,last_name,email,phone,status,marketing_opt_in,lifetime_value,order_count,created_at FROM customers WHERE id=$1', [id]),
    db.query('SELECT id,label,recipient,address_line_1,address_line_2,city,state,postal_code,country_code,is_default_shipping,is_default_billing FROM addresses WHERE customer_id=$1 ORDER BY is_default_shipping DESC', [id]),
    db.query(`SELECT COUNT(*)::bigint AS orders,COALESCE(SUM(grand_total),0)::numeric(14,2) AS spend,MAX(placed_at) AS last_order FROM orders WHERE customer_id=$1 AND status NOT IN ('cancelled','refunded')`, [id]),
  ])
  if (!customer.rowCount) throw httpError(404, 'Customer not found.', 'CUSTOMER_NOT_FOUND')
  res.json({ ...customer.rows[0], addresses: addresses.rows, summary: summary.rows[0] })
}))

router.put('/api/customers/:id', asyncRoute(async (req, res) => {
  const id = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  const body = req.body || {}
  const firstName = typeof body.first_name === 'string' ? body.first_name.trim() : ''
  const lastName = typeof body.last_name === 'string' ? body.last_name.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const status = String(body.status || 'active')
  if (!id) throw httpError(400, 'Customer ID must be a positive integer.', 'INVALID_CUSTOMER_ID')
  if (!firstName || !lastName || !/^\S+@\S+\.\S+$/.test(email)) {
    throw httpError(400, 'first_name, last_name and a valid email are required.', 'INVALID_CUSTOMER')
  }
  if (!['active', 'inactive', 'blocked'].includes(status)) {
    throw httpError(422, 'status must be active, inactive or blocked.', 'INVALID_CUSTOMER_STATUS')
  }
  if (body.phone != null && typeof body.phone !== 'string') {
    throw httpError(400, 'phone must be a string.', 'INVALID_CUSTOMER_PHONE')
  }
  if (body.marketing_opt_in != null && typeof body.marketing_opt_in !== 'boolean') {
    throw httpError(400, 'marketing_opt_in must be a boolean.', 'INVALID_MARKETING_PREFERENCE')
  }
  const result = await db.query(`
    UPDATE customers
    SET first_name=$1,last_name=$2,email=$3,phone=$4,status=$5,marketing_opt_in=$6,updated_at=NOW()
    WHERE id=$7
    RETURNING id,customer_number,first_name,last_name,email,phone,status,marketing_opt_in,updated_at
  `, [firstName, lastName, email, body.phone || null, status, body.marketing_opt_in === true, id])
  if (!result.rowCount) throw httpError(404, 'Customer not found.', 'CUSTOMER_NOT_FOUND')
  logger.info('Customer replaced', { customer_id: id })
  res.json(result.rows[0])
}))

router.delete('/api/customers/:id', asyncRoute(async (req, res) => {
  const id = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  if (!id) throw httpError(400, 'Customer ID must be a positive integer.', 'INVALID_CUSTOMER_ID')
  const result = await db.query(`UPDATE customers SET status='inactive',updated_at=NOW() WHERE id=$1 AND status <> 'inactive' RETURNING id`, [id])
  if (!result.rowCount) {
    const existing = await db.query('SELECT id FROM customers WHERE id=$1', [id])
    if (!existing.rowCount) throw httpError(404, 'Customer not found.', 'CUSTOMER_NOT_FOUND')
    throw httpError(409, 'Customer is already inactive.', 'CUSTOMER_ALREADY_INACTIVE')
  }
  logger.info('Customer deactivated', { customer_id: id })
  res.status(204).end()
}))

router.post('/api/customers/:id/addresses', asyncRoute(async (req, res) => {
  const customerID = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  const body = req.body || {}
  const required = ['recipient', 'address_line_1', 'city', 'state', 'postal_code']
  if (!customerID || required.some((key) => !String(body[key] || '').trim())) {
    throw httpError(400, 'recipient, address_line_1, city, state and postal_code are required.', 'INVALID_ADDRESS')
  }
  const result = await db.transaction(async (client) => {
    const customer = await client.query('SELECT id FROM customers WHERE id=$1 FOR UPDATE', [customerID])
    if (!customer.rowCount) throw httpError(404, 'Customer not found.', 'CUSTOMER_NOT_FOUND')
    const makeDefault = body.is_default === true
    if (makeDefault) await client.query('UPDATE addresses SET is_default_shipping=FALSE,is_default_billing=FALSE WHERE customer_id=$1', [customerID])
    const address = await client.query(`
      INSERT INTO addresses (customer_id,label,recipient,phone,address_line_1,address_line_2,city,state,postal_code,country_code,is_default_shipping,is_default_billing)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)
      RETURNING id,customer_id,label,recipient,address_line_1,address_line_2,city,state,postal_code,country_code,is_default_shipping,is_default_billing
    `, [customerID, body.label || 'Home', body.recipient, body.phone || null, body.address_line_1, body.address_line_2 || null, body.city, body.state, body.postal_code, body.country_code || 'IN', makeDefault])
    return address.rows[0]
  }, 'commerce.customer_add_address')
  res.status(201).json(result)
}))

router.get('/api/customers/:id/orders', asyncRoute(async (req, res) => {
  const id = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  if (!id) throw httpError(400, 'Customer ID must be a positive integer.', 'INVALID_CUSTOMER_ID')
  const { page, limit } = pageOptions(req, 100)
  const result = await db.query(`SELECT id,order_number,status,payment_status,grand_total,currency,placed_at FROM orders WHERE customer_id=$1 ORDER BY placed_at DESC LIMIT $2 OFFSET $3`, [id, limit, (page - 1) * limit])
  const count = await db.query('SELECT COUNT(*)::bigint AS count FROM orders WHERE customer_id=$1', [id])
  sendPage(res, result.rows, count.rows[0].count, page, limit)
}))

export default router
