import { Router } from 'express'
import crypto from 'node:crypto'
import * as db from '../db.js'
import { asyncRoute, httpError, integer } from '../lib/http.js'
import { checkout, refreshCartTotals, requireActiveCart } from '../services/checkout.js'
import { checkoutCounter } from '../telemetry/metrics.js'

const router = Router()

router.get('/api/carts/:id', asyncRoute(async (req, res) => {
  const id = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  if (!id) throw httpError(400, 'Cart ID must be a positive integer.', 'INVALID_CART_ID')
  const [cart, items] = await Promise.all([
    db.query('SELECT * FROM carts WHERE id=$1', [id]),
    db.query(`SELECT ci.id,ci.product_id,ci.quantity,ci.unit_price,p.title,p.sku,p.stock FROM cart_items ci JOIN products p ON p.id=ci.product_id WHERE ci.cart_id=$1 ORDER BY ci.added_at`, [id]),
  ])
  if (!cart.rowCount) throw httpError(404, 'Cart not found.', 'CART_NOT_FOUND')
  res.json({ ...cart.rows[0], items: items.rows })
}))

router.post('/api/carts', asyncRoute(async (req, res) => {
  const customerID = Number(req.body?.customer_id)
  if (!Number.isInteger(customerID) || customerID < 1) throw httpError(400, 'A valid customer_id is required.', 'INVALID_CUSTOMER')
  const result = await db.query(`INSERT INTO carts (cart_number,customer_id,status,currency) VALUES ($1,$2,'active','INR') RETURNING id,cart_number,customer_id,status,created_at`, [`CRT-${crypto.randomBytes(6).toString('hex').toUpperCase()}`, customerID])
  res.status(201).json(result.rows[0])
}))

router.post('/api/carts/:id/items', asyncRoute(async (req, res) => {
  const cartID = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  const productID = Number(req.body?.product_id)
  const quantity = Number(req.body?.quantity)
  if (!cartID || !Number.isInteger(productID) || productID < 1 || !Number.isInteger(quantity) || quantity < 1 || quantity > 25) throw httpError(400, 'Valid cart_id, product_id and quantity are required.', 'INVALID_CART_ITEM')
  await db.transaction(async (client) => {
    await requireActiveCart(client, cartID)
    const product = await client.query('SELECT id,unit_price,stock FROM products WHERE id=$1 AND is_active FOR SHARE', [productID])
    if (!product.rowCount) throw httpError(404, 'Product not found.', 'PRODUCT_NOT_FOUND')
    if (Number(product.rows[0].stock) < quantity) throw httpError(409, 'Insufficient stock.', 'INSUFFICIENT_STOCK')
    await client.query(`INSERT INTO cart_items (cart_id,product_id,quantity,unit_price) VALUES ($1,$2,$3,$4) ON CONFLICT (cart_id,product_id) DO UPDATE SET quantity=cart_items.quantity + EXCLUDED.quantity, unit_price=EXCLUDED.unit_price`, [cartID, productID, quantity, product.rows[0].unit_price])
    await refreshCartTotals(client, cartID)
  }, 'commerce.cart_add_item')
  res.status(201).json(await (async () => (await db.query('SELECT * FROM carts WHERE id=$1', [cartID])).rows[0])())
}))

router.patch('/api/carts/:id/items/:itemID', asyncRoute(async (req, res) => {
  const cartID = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  const itemID = integer(req.params.itemID, 0, 1, Number.MAX_SAFE_INTEGER)
  const quantity = Number(req.body?.quantity)
  if (!cartID || !itemID || !Number.isInteger(quantity) || quantity < 0 || quantity > 25) throw httpError(400, 'quantity must be an integer from 0 to 25.', 'INVALID_QUANTITY')
  await db.transaction(async (client) => {
    await requireActiveCart(client, cartID)
    const item = await client.query('SELECT id,product_id FROM cart_items WHERE id=$1 AND cart_id=$2 FOR UPDATE', [itemID, cartID])
    if (!item.rowCount) throw httpError(404, 'Cart item not found.', 'CART_ITEM_NOT_FOUND')
    if (quantity === 0) await client.query('DELETE FROM cart_items WHERE id=$1', [itemID])
    else {
      const product = await client.query('SELECT stock FROM products WHERE id=$1', [item.rows[0].product_id])
      if (Number(product.rows[0].stock) < quantity) throw httpError(409, 'Insufficient stock.', 'INSUFFICIENT_STOCK')
      await client.query('UPDATE cart_items SET quantity=$1 WHERE id=$2', [quantity, itemID])
    }
    await refreshCartTotals(client, cartID)
  }, 'commerce.cart_update_item')
  res.json((await db.query('SELECT * FROM carts WHERE id=$1', [cartID])).rows[0])
}))

router.put('/api/carts/:id/items/:itemID', asyncRoute(async (req, res) => {
  const cartID = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  const itemID = integer(req.params.itemID, 0, 1, Number.MAX_SAFE_INTEGER)
  const quantity = Number(req.body?.quantity)
  if (!cartID || !itemID || !Number.isInteger(quantity) || quantity < 1 || quantity > 25) {
    throw httpError(400, 'quantity must be an integer from 1 to 25.', 'INVALID_QUANTITY')
  }
  await db.transaction(async (client) => {
    await requireActiveCart(client, cartID)
    const item = await client.query('SELECT id,product_id FROM cart_items WHERE id=$1 AND cart_id=$2 FOR UPDATE', [itemID, cartID])
    if (!item.rowCount) throw httpError(404, 'Cart item not found.', 'CART_ITEM_NOT_FOUND')
    const product = await client.query('SELECT stock FROM products WHERE id=$1', [item.rows[0].product_id])
    if (Number(product.rows[0].stock) < quantity) throw httpError(409, 'Insufficient stock.', 'INSUFFICIENT_STOCK')
    await client.query('UPDATE cart_items SET quantity=$1 WHERE id=$2', [quantity, itemID])
    await refreshCartTotals(client, cartID)
  }, 'commerce.cart_replace_item')
  res.json((await db.query('SELECT * FROM carts WHERE id=$1', [cartID])).rows[0])
}))

router.delete('/api/carts/:id', asyncRoute(async (req, res) => {
  const cartID = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  if (!cartID) throw httpError(400, 'Cart ID must be a positive integer.', 'INVALID_CART_ID')
  const result = await db.query(`UPDATE carts SET status='abandoned',updated_at=NOW() WHERE id=$1 AND status='active' RETURNING id`, [cartID])
  if (!result.rowCount) {
    const existing = await db.query('SELECT id,status FROM carts WHERE id=$1', [cartID])
    if (!existing.rowCount) throw httpError(404, 'Cart not found.', 'CART_NOT_FOUND')
    throw httpError(409, 'Only active carts can be abandoned.', 'CART_NOT_ACTIVE')
  }
  res.status(204).end()
}))

router.delete('/api/carts/:id/items/:itemID', asyncRoute(async (req, res) => {
  const cartID = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  const itemID = integer(req.params.itemID, 0, 1, Number.MAX_SAFE_INTEGER)
  if (!cartID || !itemID) throw httpError(400, 'Valid cart and item IDs are required.', 'INVALID_CART_ITEM')
  await db.transaction(async (client) => {
    await requireActiveCart(client, cartID)
    const result = await client.query('DELETE FROM cart_items WHERE id=$1 AND cart_id=$2', [itemID, cartID])
    if (!result.rowCount) throw httpError(404, 'Cart item not found.', 'CART_ITEM_NOT_FOUND')
    await refreshCartTotals(client, cartID)
  }, 'commerce.cart_remove_item')
  res.status(204).end()
}))

router.post('/api/carts/:id/checkout', asyncRoute(async (req, res) => {
  const cartID = integer(req.params.id, 0, 1, Number.MAX_SAFE_INTEGER)
  if (!cartID) throw httpError(400, 'Cart ID must be a positive integer.', 'INVALID_CART_ID')
  try {
    const order = await db.transaction(async (client) => {
      const cartResult = await client.query("SELECT * FROM carts WHERE id=$1 AND status='active' FOR UPDATE", [cartID])
      if (!cartResult.rowCount) throw httpError(404, 'Active cart not found.', 'CART_NOT_FOUND')
      const cart = cartResult.rows[0]
      const itemsResult = await client.query('SELECT product_id,quantity FROM cart_items WHERE cart_id=$1 ORDER BY id', [cartID])
      const created = await checkout(client, { customerID: cart.customer_id, items: itemsResult.rows, couponCode: req.body?.coupon_code, method: req.body?.payment_method || 'upi', source: 'cart' })
      await client.query("UPDATE carts SET status='converted',converted_order_id=$1,updated_at=NOW() WHERE id=$2", [created.id, cartID])
      return created
    }, 'commerce.cart_checkout')
    res.status(201).json(order)
  } catch (error) {
    checkoutCounter.add(1, { result: 'failure' })
    throw error
  }
}))

export default router
