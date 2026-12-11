export const routes = [
  '/api/products?limit=50&sort=popular',
  '/api/search?q=portable',
  '/api/reports/sales?days=90',
  '/api/reports/funnel?days=90',
  '/api/inventory?low_stock=true&limit=50',
  '/api/webhooks?status=pending&limit=20',
  '/api/overview',
  '/api/categories',
]

export const profiles = {
  normal: { durationMs: 30_000, concurrency: 8, requestTimeoutMs: 5_000, retryDelayMs: 100, maxConsecutiveErrors: 5 },
  stress: { durationMs: 45_000, concurrency: 24, requestTimeoutMs: 5_000, retryDelayMs: 100, maxConsecutiveErrors: 5 },
}
