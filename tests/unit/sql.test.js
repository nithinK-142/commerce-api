import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import config from '../../src/config.js'
import { qualifyRelations, table } from '../../src/sql.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

test('table only qualifies known commerce relations', () => {
  assert.equal(table('products'), `"${config.databaseSchema}"."products"`)
  assert.throws(() => table('users'), /Unknown commerce table/)
})

test('SQL relation names are schema-qualified', () => {
  const sql = 'SELECT * FROM products p JOIN categories c ON c.id=p.category_id UPDATE customers SET status=$1'
  assert.equal(
    qualifyRelations(sql),
    `SELECT * FROM "${config.databaseSchema}"."products" p JOIN "${config.databaseSchema}"."categories" c ON c.id=p.category_id UPDATE "${config.databaseSchema}"."customers" SET status=$1`,
  )
})

test('migration defines the commerce tables used by the database layer', () => {
  const migration = fs.readFileSync(path.join(root, 'migrations/001_commerce_schema.sql'), 'utf8')
  for (const name of ['products', 'customers', 'orders', 'payments', 'shipments', 'inventory_movements', 'webhook_events']) {
    assert.match(migration, new RegExp(`CREATE TABLE IF NOT EXISTS ${name}\\b`))
  }
})
