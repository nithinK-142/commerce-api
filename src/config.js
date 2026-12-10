import './env.js'

function integer(name, fallback, minimum, maximum) {
  const value = Number.parseInt(process.env[name] || '', 10)
  if (!Number.isInteger(value)) return fallback
  return Math.min(maximum, Math.max(minimum, value))
}

const schema = process.env.DB_SCHEMA || 'commerce_test'
if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schema) || !schema.startsWith('commerce_test')) {
  throw new Error('DB_SCHEMA must start with commerce_test.')
}

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: integer('PORT', 3001, 1, 65535),
  databaseURL: process.env.DATABASE_URL || '',
  databaseSchema: schema,
  databasePoolMax: integer('DB_POOL_MAX', 8, 1, 20),
  databaseQueryTimeoutMs: integer('DB_QUERY_TIMEOUT_MS', 15000, 1000, 120000),
  simulationToken: process.env.SIMULATION_TOKEN || 'local-simulation-token',
  seedProfile: process.env.SEED_PROFILE || 'standard',
  seed: integer('SEED', 20261209, 1, 2147483647),
  seedCustomers: integer('SEED_CUSTOMERS', 0, 0, 100000),
  seedProducts: integer('SEED_PRODUCTS', 0, 0, 25000),
  seedOrders: integer('SEED_ORDERS', 0, 0, 500000),
  seedReviewsPerProduct: integer('SEED_REVIEWS_PER_PRODUCT', 3, 1, 10),
  otlpEndpoint: (process.env.OTLP_ENDPOINT || 'http://127.0.0.1:4318').replace(/\/$/, ''),
  otlpToken: process.env.SENTINEL_OTLP_TOKEN || '',
  serviceName: process.env.OTEL_SERVICE_NAME || 'commerce-api',
  environment: process.env.DEPLOYMENT_ENVIRONMENT || 'development',
}

export default config
