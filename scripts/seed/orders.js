import { faker } from '@faker-js/faker'
import { orderStatusWeights, paymentMethods, carriers, indianCities, providers, weighted, pickMany, chance, money, pastDate, pick, round, insertRows, insertReturning, buildValues } from './helpers.js'

export function makeOrders(count, products, customers) {
  const orders = []
  const customerTotals = new Map()

  for (let index = 1; index <= count; index += 1) {
    const customerID = faker.number.int({ min: 1, max: customers })
    const customer = faker.helpers.arrayElement(['web', 'mobile', 'marketplace', 'admin', 'api'])
    const status = weighted(orderStatusWeights)
    const createdAt = pastDate(210)
    const selected = pickMany(products, 1, 5)
    let subtotal = 0
    const items = selected.map((product) => {
      const quantity = faker.number.int({ min: 1, max: 4 })
      const lineTotal = product.price * quantity
      subtotal += lineTotal
      return { product, quantity, lineTotal }
    })
    const couponID = chance(18) ? faker.number.int({ min: 1, max: 40 }) : null
    const discount = couponID ? round(subtotal * faker.number.float({ min: 0.03, max: 0.2, fractionDigits: 2 })) : 0
    const shipping = subtotal - discount >= 1999 ? 0 : money(45, 180)
    const tax = round((subtotal - discount) * 0.05)
    const total = round(subtotal - discount + shipping + tax)
    const paymentStatus = status === 'cancelled' ? 'refunded' : status === 'refunded' ? 'refunded' : status === 'pending' ? 'pending' : 'paid'
    const fulfillment = status === 'delivered' || status === 'shipped' ? 'fulfilled' : status === 'packed' ? 'partial' : 'unfulfilled'
    const orderNumber = `ORD-${createdAt.toISOString().slice(2, 10).replace(/-/g, '')}-${String(index).padStart(7, '0')}`
    const order = {
      reference: orderNumber,
      customerID,
      status,
      paymentStatus,
      fulfillment,
      subtotal: round(subtotal),
      discount,
      shipping,
      tax,
      total,
      couponID,
      createdAt,
      items,
      source: customer,
    }
    orders.push(order)
    const current = customerTotals.get(customerID) || { count: 0, total: 0 }
    if (status !== 'cancelled' && status !== 'refunded') {
      current.count += 1
      current.total += total
    }
    customerTotals.set(customerID, current)
  }
  return { orders, customerTotals }
}

export async function seedOrders(client, context, count) {
  console.log(`Creating ${count.toLocaleString()} orders and their related records...`)
  const generated = makeOrders(count, context.products, context.customers)
  const orderRows = generated.orders.map((order) => [
    order.reference, order.customerID, context.defaults.get(order.customerID), context.defaults.get(order.customerID),
    order.couponID, order.status, order.paymentStatus, order.fulfillment, 'INR', order.subtotal,
    order.discount, order.shipping, order.tax, order.total, order.source, null, order.createdAt, order.createdAt,
  ])

  const created = await insertReturning(client, 'orders', [
    'order_number', 'customer_id', 'shipping_address_id', 'billing_address_id', 'coupon_id', 'status',
    'payment_status', 'fulfillment_status', 'currency', 'items_subtotal', 'discount_total',
    'shipping_amount', 'tax_amount', 'grand_total', 'source', 'notes', 'placed_at', 'updated_at',
  ], orderRows, 'id, order_number')

  const createdByReference = new Map(created.map((row) => [row.order_number, row]))
  const itemRows = []
  const paymentRows = []
  const shipmentRows = []
  const shipmentEvents = []
  const inventoryRows = []
  const redemptionRows = []
  const shipmentStatus = { packed: 'label_created', shipped: 'in_transit', delivered: 'delivered' }

  for (let index = 0; index < generated.orders.length; index += 1) {
    const order = generated.orders[index]
    const saved = createdByReference.get(order.reference)
    for (const item of order.items) {
      itemRows.push([
        saved.id, item.product.id, item.product.sku, item.product.title, item.quantity,
        item.product.price, 0, round(item.lineTotal),
      ])
      inventoryRows.push([
        item.product.id, 'sale', -item.quantity, 'order', saved.id,
        `Seeded sale for ${saved.order_number}`, order.createdAt,
      ])
    }

    const paymentStatus = order.paymentStatus === 'paid' ? 'captured' : order.paymentStatus
    paymentRows.push([
      `PAY-${String(index + 1).padStart(9, '0')}`, saved.id, pick(providers), `PAYREF-${faker.string.alphanumeric(16).toUpperCase()}`,
      pick(paymentMethods), paymentStatus, order.total, paymentStatus === 'refunded' ? order.total : 0, 'INR', paymentStatus === 'failed' ? 'PAYMENT_DECLINED' : null,
      order.createdAt, order.createdAt,
    ])

    if (shipmentStatus[order.status]) {
      const shipmentID = shipmentRows.length + 1
      const shippedAt = order.status === 'packed' ? null : order.createdAt
      const deliveredAt = order.status === 'delivered' ? new Date(order.createdAt.getTime() + faker.number.int({ min: 1, max: 6 }) * 86400000) : null
      shipmentRows.push([
        shipmentID, `SHP-${String(shipmentID).padStart(9, '0')}`, saved.id, pick(carriers), pick(['standard', 'express', 'same_day']),
        `TRK${faker.string.alphanumeric(16).toUpperCase()}`, shipmentStatus[order.status],
        new Date(order.createdAt.getTime() + faker.number.int({ min: 2, max: 8 }) * 86400000), shippedAt, deliveredAt,
        order.createdAt, order.createdAt,
      ])
      shipmentEvents.push([
        shipmentID, 'label_created', pick(indianCities).join(', '), 'Shipping label generated', order.createdAt,
      ])
      if (order.status === 'shipped' || order.status === 'delivered') shipmentEvents.push([
        shipmentID, 'in_transit', pick(indianCities).join(', '), 'Parcel received at sorting facility', new Date(order.createdAt.getTime() + 86400000),
      ])
      if (order.status === 'delivered') shipmentEvents.push([
        shipmentID, 'delivered', pick(indianCities).join(', '), 'Delivered to recipient', deliveredAt,
      ])
    }

    if (order.couponID) redemptionRows.push([
      order.couponID, order.customerID, saved.id, order.discount, order.createdAt,
    ])
  }

  const soldByProduct = new Map()
  for (const order of generated.orders) {
    for (const item of order.items) soldByProduct.set(item.product.id, (soldByProduct.get(item.product.id) || 0) + item.quantity)
  }
  const openingDate = new Date(Date.now() - 230 * 86400000)
  const openingMovements = context.products.map((product) => [
    product.id, 'opening', product.stock + (soldByProduct.get(product.id) || 0),
    'seed', null, 'Opening balance before seeded order history', openingDate,
  ])
  inventoryRows.unshift(...openingMovements)

  await insertRows(client, 'order_items', ['order_id', 'product_id', 'sku', 'product_title', 'quantity', 'unit_price', 'discount_amount', 'line_total'], itemRows)
  await insertRows(client, 'payments', ['payment_number', 'order_id', 'provider', 'provider_reference', 'method', 'status', 'amount', 'refunded_amount', 'currency', 'failure_code', 'created_at', 'updated_at'], paymentRows)
  await insertRows(client, 'shipments', ['id', 'shipment_number', 'order_id', 'carrier', 'service_level', 'tracking_number', 'status', 'estimated_delivery', 'shipped_at', 'delivered_at', 'created_at', 'updated_at'], shipmentRows)
  await insertRows(client, 'shipment_events', ['shipment_id', 'status', 'location', 'description', 'occurred_at'], shipmentEvents)
  await insertRows(client, 'inventory_movements', ['product_id', 'movement_type', 'quantity_delta', 'reference_type', 'reference_id', 'notes', 'created_at'], inventoryRows)
  await insertRows(client, 'coupon_redemptions', ['coupon_id', 'customer_id', 'order_id', 'discount_amount', 'redeemed_at'], redemptionRows)

  const customerTotalRows = [...generated.customerTotals].map(([customerID, totals]) => [customerID, round(totals.total), totals.count])
  for (let offset = 0; offset < customerTotalRows.length; offset += 500) {
    const batch = buildValues(customerTotalRows.slice(offset, offset + 500), ['bigint', 'numeric', 'integer'])
    await client.query(`UPDATE customers AS c SET lifetime_value=v.lifetime_value,order_count=v.order_count FROM (VALUES ${batch.tuples}) AS v(id,lifetime_value,order_count) WHERE c.id=v.id`, batch.values)
  }

  return { orders: created, generated }
}
