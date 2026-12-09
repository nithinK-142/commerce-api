import { Router } from 'express'
import * as db from '../db.js'
import { amount } from '../lib/money.js'
import { asyncRoute, httpError, integer } from '../lib/http.js'
import { pageOptions, sendPage } from '../lib/pagination.js'
import logger from '../telemetry/logger.js'

const router = Router()

router.get('/api/payments', asyncRoute(async (req, res) => {
  const { page, limit } = pageOptions(req, 100)
  const status = String(req.query.status || '').trim()
  const result = await db.query(`SELECT p.id,p.payment_number,p.provider,p.method,p.status,p.amount,p.refunded_amount,p.currency,p.created_at,o.order_number,o.customer_id FROM payments p JOIN orders o ON o.id=p.order_id WHERE ($1::text IS NULL OR p.status=$1) ORDER BY p.created_at DESC LIMIT $2 OFFSET $3`, [status || null, limit, (page - 1) * limit])
  const count = await db.query('SELECT COUNT(*)::bigint AS count FROM payments WHERE ($1::text IS NULL OR status=$1)', [status || null])
  sendPage(res, result.rows, count.rows[0].count, page, limit)
}))

router.get('/api/payments/:id', asyncRoute(async (req, res) => {
  const id = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  if (!id) throw httpError(400, 'Payment ID must be a positive integer.', 'INVALID_PAYMENT_ID')
  const result = await db.query(`SELECT p.id,p.payment_number,p.order_id,p.provider,p.provider_reference,p.method,p.status,p.amount,p.refunded_amount,p.currency,p.failure_code,p.created_at,p.updated_at,o.order_number FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.id=$1`, [id])
  if (!result.rowCount) throw httpError(404, 'Payment not found.', 'PAYMENT_NOT_FOUND')
  res.json(result.rows[0])
}))

router.post('/api/payments/:id/refund', asyncRoute(async (req, res) => {
  const id = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  const requestedAmount = req.body?.amount == null ? null : Number(req.body.amount)
  const result = await db.transaction(async (client) => {
    const payment = await client.query('SELECT * FROM payments WHERE id=$1 FOR UPDATE', [id])
    if (!payment.rowCount) throw httpError(404, 'Payment not found.', 'PAYMENT_NOT_FOUND')
    const current = payment.rows[0]
    if (!['captured', 'partially_refunded'].includes(current.status)) throw httpError(409, 'Payment is not refundable.', 'PAYMENT_NOT_REFUNDABLE')
    const remaining = Number(current.amount) - Number(current.refunded_amount)
    const refund = requestedAmount == null ? remaining : amount(requestedAmount)
    if (!(refund > 0) || refund > remaining) throw httpError(422, 'Refund amount exceeds the remaining captured amount.', 'INVALID_REFUND_AMOUNT')
    const newRefunded = amount(Number(current.refunded_amount) + refund)
    const status = newRefunded >= Number(current.amount) ? 'refunded' : 'partially_refunded'
    const updated = await client.query('UPDATE payments SET refunded_amount=$1,status=$2,updated_at=NOW() WHERE id=$3 RETURNING id,payment_number,status,amount,refunded_amount', [newRefunded, status, id])
    await client.query("UPDATE orders SET payment_status=$1,status=CASE WHEN $1='refunded' THEN 'refunded' ELSE status END,updated_at=NOW() WHERE id=$2", [status, current.order_id])
    return updated.rows[0]
  }, 'commerce.payment_refund')
  logger.warn('Payment refund issued', { payment_id: id, amount: result.refunded_amount, status: result.status })
  res.json(result)
}))

export default router
