import config from './config.js'

const schema = `"${config.databaseSchema}"`
const tables = new Set([
  'schema_migrations', 'categories', 'brands', 'products', 'customers', 'addresses',
  'carts', 'cart_items', 'coupons', 'orders', 'order_items', 'payments', 'shipments',
  'shipment_events', 'inventory_movements', 'reviews', 'coupon_redemptions',
  'webhook_events', 'idempotency_keys',
])

export function table(name) {
  if (!tables.has(name)) throw new Error(`Unknown commerce table: ${name}`)
  return `${schema}."${name}"`
}

export function qualifyRelations(sql) {
  const qualify = (_match, prefix, relation) => tables.has(relation.toLowerCase())
    ? `${prefix}${table(relation.toLowerCase())}`
    : `${prefix}${relation}`

  return sql
    .replace(/(\b(?:FROM|JOIN|UPDATE|INTO|REFERENCES)\s+)([a-z_][a-z0-9_]*)/gi, qualify)
    .replace(/(\b(?:ALTER\s+TABLE|CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?|ON)\s+)([a-z_][a-z0-9_]*)/gi, qualify)
}
