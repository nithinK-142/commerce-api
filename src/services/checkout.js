import { httpError } from '../lib/http.js'
import { amount } from '../lib/money.js'
import { orderNumber, paymentNumber, shipmentNumber } from '../lib/identifiers.js'
import { carriers, paymentMethods } from '../domain/constants.js'
import { randomInt, randomUUID } from 'node:crypto'
import { withSpan } from '../telemetry/tracing.js'
import { orderCounter, checkoutCounter } from '../telemetry/metrics.js'
import logger from '../telemetry/logger.js'

export async function refreshCartTotals(client, cartID) {
  await client.query(`
    UPDATE carts SET
      subtotal = COALESCE((SELECT SUM(quantity * unit_price) FROM cart_items WHERE cart_id = $1), 0),
      item_count = COALESCE((SELECT SUM(quantity) FROM cart_items WHERE cart_id = $1), 0),
      updated_at = NOW()
    WHERE id = $1
  `, [cartID])
}

export async function requireActiveCart(client, cartID) {
  const result = await client.query("SELECT id FROM carts WHERE id=$1 AND status='active' FOR UPDATE", [cartID])
  if (!result.rowCount) throw httpError(404, 'Active cart not found.', 'CART_NOT_FOUND')
}

export async function checkout(client, { customerID, addressID, items, couponCode, method = 'upi', source = 'api' }) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 30) {
    throw httpError(400, 'Checkout requires between 1 and 30 items.', 'INVALID_ORDER_ITEMS')
  }
  if (!Number.isInteger(Number(customerID)) || Number(customerID) < 1) {
    throw httpError(400, 'A valid customer_id is required.', 'INVALID_CUSTOMER')
  }
  if (!paymentMethods.includes(method)) throw httpError(400, 'Unsupported payment method.', 'INVALID_PAYMENT_METHOD')

  return withSpan('commerce.checkout', { 'commerce.channel': source, 'payment.method': method }, async (span) => {
    const customerResult = await client.query('SELECT id, email, first_name, last_name FROM customers WHERE id = $1 AND status = $2', [customerID, 'active'])
    if (!customerResult.rowCount) throw httpError(404, 'Customer not found or inactive.', 'CUSTOMER_NOT_FOUND')

    const quantities = new Map()
    for (const item of items) {
      const productID = Number(item.product_id)
      const quantity = Number(item.quantity)
      if (!Number.isInteger(productID) || productID < 1 || !Number.isInteger(quantity) || quantity < 1 || quantity > 25) {
        throw httpError(400, 'Each item requires a valid product_id and quantity from 1 to 25.', 'INVALID_ORDER_ITEM')
      }
      quantities.set(productID, (quantities.get(productID) || 0) + quantity)
    }
    if ([...quantities.values()].some((quantity) => quantity > 25)) {
      throw httpError(400, 'Combined quantity for a product cannot exceed 25.', 'INVALID_ORDER_ITEM')
    }

    const productIDs = [...quantities.keys()]
    const productsResult = await client.query(`
      SELECT id, sku, title, unit_price, stock
      FROM products
      WHERE id = ANY($1::bigint[]) AND is_active = TRUE
      ORDER BY id
      FOR UPDATE
    `, [productIDs])
    if (productsResult.rowCount !== productIDs.length) throw httpError(404, 'One or more products are unavailable.', 'PRODUCT_UNAVAILABLE')

    const lineItems = productsResult.rows.map((product) => {
      const quantity = quantities.get(Number(product.id))
      if (Number(product.stock) < quantity) throw httpError(409, `Insufficient stock for ${product.title}.`, 'INSUFFICIENT_STOCK')
      return { ...product, quantity, lineTotal: amount(Number(product.unit_price) * quantity) }
    })
    const subtotal = amount(lineItems.reduce((sum, item) => sum + item.lineTotal, 0))

    let coupon = null
    let discount = 0
    if (couponCode) {
      const couponResult = await client.query(`
        SELECT * FROM coupons
        WHERE code = UPPER($1) AND is_active = TRUE
          AND starts_at <= NOW() AND (ends_at IS NULL OR ends_at > NOW())
          AND (usage_limit IS NULL OR usage_count < usage_limit)
        FOR UPDATE
      `, [couponCode])
      coupon = couponResult.rows[0]
      if (!coupon) throw httpError(422, 'Coupon is invalid, expired, or fully redeemed.', 'COUPON_UNAVAILABLE')
      if (subtotal < Number(coupon.minimum_order_value)) throw httpError(422, 'Order does not meet the coupon minimum.', 'COUPON_MINIMUM_NOT_MET')
      discount = coupon.discount_type === 'percentage'
        ? amount(subtotal * Number(coupon.discount_value) / 100)
        : Math.min(subtotal, Number(coupon.discount_value))
    }

    const shipping = subtotal - discount >= 1999 ? 0 : 79
    const tax = amount((subtotal - discount) * 0.05)
    const grandTotal = amount(subtotal - discount + shipping + tax)
    const paymentStatus = method === 'cod' ? 'pending' : 'paid'
    const orderStatus = method === 'cod' ? 'confirmed' : 'processing'
    const fulfillmentStatus = 'unfulfilled'
    const ref = orderNumber()
    const addressResult = addressID
      ? await client.query('SELECT id FROM addresses WHERE id = $1 AND customer_id = $2', [addressID, customerID])
      : await client.query('SELECT id FROM addresses WHERE customer_id = $1 AND is_default_shipping = TRUE LIMIT 1', [customerID])
    if (!addressResult.rowCount) throw httpError(422, 'A valid shipping address is required.', 'SHIPPING_ADDRESS_REQUIRED')
    const shippingAddressID = addressResult.rows[0].id

    const orderResult = await client.query(`
      INSERT INTO orders (
        order_number, customer_id, shipping_address_id, billing_address_id, coupon_id,
        status, payment_status, fulfillment_status, currency, items_subtotal,
        discount_total, shipping_amount, tax_amount, grand_total, source
      ) VALUES ($1,$2,$3,$3,$4,$5,$6,$7,'INR',$8,$9,$10,$11,$12,$13)
      RETURNING id, order_number, status, payment_status, grand_total, placed_at
    `, [ref, customerID, shippingAddressID, coupon?.id || null, orderStatus, paymentStatus, fulfillmentStatus, subtotal, discount, shipping, tax, grandTotal, source])
    const order = orderResult.rows[0]

    for (const item of lineItems) {
      await client.query(`
        INSERT INTO order_items (order_id, product_id, sku, product_title, quantity, unit_price, line_total)
        VALUES ($1,$2,$3,$4,$5,$6,$7)
      `, [order.id, item.id, item.sku, item.title, item.quantity, item.unit_price, item.lineTotal])
      await client.query('UPDATE products SET stock = stock - $1, updated_at = NOW() WHERE id = $2', [item.quantity, item.id])
      await client.query(`
        INSERT INTO inventory_movements (product_id, movement_type, quantity_delta, reference_type, reference_id, notes)
        VALUES ($1, 'sale', $2, 'order', $3, $4)
      `, [item.id, -item.quantity, order.id, `Checkout ${order.order_number}`])
    }

    await client.query(`
      INSERT INTO payments (payment_number, order_id, provider, provider_reference, method, status, amount, currency)
      VALUES ($1,$2,$3,$4,$5,$6,$7,'INR')
    `, [paymentNumber(), order.id, method === 'upi' ? 'razorpay' : 'test-gateway', `TEST-${randomUUID()}`, method, method === 'cod' ? 'pending' : 'captured', grandTotal])

    await client.query(`
      INSERT INTO shipments (shipment_number, order_id, carrier, service_level, tracking_number, status, estimated_delivery)
      VALUES ($1,$2,$3,'standard',$4,'label_created',NOW() + INTERVAL '4 days')
    `, [shipmentNumber(), order.id, carriers[randomInt(0, carriers.length)], `TRK-${randomUUID().slice(0, 16).toUpperCase()}`])

    if (coupon) {
      await client.query('UPDATE coupons SET usage_count = usage_count + 1 WHERE id = $1', [coupon.id])
      await client.query('INSERT INTO coupon_redemptions (coupon_id, customer_id, order_id, discount_amount) VALUES ($1,$2,$3,$4)', [coupon.id, customerID, order.id, discount])
    }

    await client.query(`
      UPDATE customers SET order_count = order_count + 1, lifetime_value = lifetime_value + $1, updated_at = NOW()
      WHERE id = $2
    `, [grandTotal, customerID])
    await client.query(`
      INSERT INTO webhook_events (event_key, event_type, source, payload, status)
      VALUES ($1, 'order.created', 'commerce-api', $2::jsonb, 'pending')
    `, [`order.created:${order.id}`, JSON.stringify({ order_id: order.id, order_number: ref, customer_id: customerID, total: grandTotal })])

    span.setAttribute('commerce.order.id', String(order.id))
    span.setAttribute('commerce.order.item_count', lineItems.length)
    span.setAttribute('commerce.order.total', grandTotal)
    orderCounter.add(1, { payment_method: method, status: orderStatus })
    checkoutCounter.add(1, { result: 'success', payment_method: method })
    logger.info('Order checked out', { order_id: order.id, order_number: ref, customer_id: customerID, item_count: lineItems.length, total: grandTotal, payment_method: method })
    return { ...order, items: lineItems.map((item) => ({ product_id: item.id, sku: item.sku, title: item.title, quantity: item.quantity, line_total: item.lineTotal })) }
  })
}

