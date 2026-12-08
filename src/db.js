import { Pool } from 'pg'
import config from './config.js'
import { withSpan } from './telemetry/tracing.js'
import { qualifyRelations, table } from './sql.js'

export const pool = new Pool({
  connectionString: config.databaseURL,
  max: config.databasePoolMax,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
  enableChannelBinding: true,
  query_timeout: config.databaseQueryTimeoutMs,
  application_name: config.serviceName,
})

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL pool error:', error.message)
})

export function scopedClient(client) {
  return {
    query(text, values) {
      if (typeof text === 'string') return client.query(qualifyRelations(text), values)
      return client.query(text)
    },
  }
}

export function query(text, values = []) {
  if (!config.databaseURL) {
    throw new Error('DATABASE_URL is required. Copy .env.example and configure a test database.')
  }
  return pool.query(qualifyRelations(text), values)
}

export async function transaction(callback, name = 'db.transaction') {
  if (!config.databaseURL) {
    throw new Error('DATABASE_URL is required. Copy .env.example and configure a test database.')
  }
  return withSpan(name, { 'db.system': 'postgresql' }, async () => {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const result = await callback(scopedClient(client))
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  })
}

export async function close() {
  await pool.end()
}

export { table, qualifyRelations }
