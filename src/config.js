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
}

export default config
