import { metrics } from '@opentelemetry/api'

const meter = metrics.getMeter('commerce-api')

export const requestCounter = meter.createCounter('commerce.http.requests', {
  description: 'HTTP requests handled by the commerce API',
})
export const requestDuration = meter.createHistogram('commerce.http.request.duration', {
  description: 'HTTP request duration',
  unit: 'ms',
})
export const orderCounter = meter.createCounter('commerce.orders.created', {
  description: 'Orders created successfully',
})
export const checkoutCounter = meter.createCounter('commerce.checkout.completed', {
  description: 'Checkout outcomes',
})
export const inventoryAdjustments = meter.createCounter('commerce.inventory.adjustments', {
  description: 'Inventory adjustments',
})
