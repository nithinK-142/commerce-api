import * as db from '../src/db.js'
import config from '../src/config.js'

async function main() {
  const result = await db.query(`
    SELECT 'categories' AS table_name, COUNT(*)::bigint AS rows FROM categories
    UNION ALL SELECT 'brands', COUNT(*)::bigint FROM brands
    UNION ALL SELECT 'products', COUNT(*)::bigint FROM products
    UNION ALL SELECT 'customers', COUNT(*)::bigint FROM customers
    UNION ALL SELECT 'addresses', COUNT(*)::bigint FROM addresses
    UNION ALL SELECT 'carts', COUNT(*)::bigint FROM carts
    UNION ALL SELECT 'cart_items', COUNT(*)::bigint FROM cart_items
    UNION ALL SELECT 'orders', COUNT(*)::bigint FROM orders
    UNION ALL SELECT 'order_items', COUNT(*)::bigint FROM order_items
    UNION ALL SELECT 'payments', COUNT(*)::bigint FROM payments
    UNION ALL SELECT 'shipments', COUNT(*)::bigint FROM shipments
    UNION ALL SELECT 'shipment_events', COUNT(*)::bigint FROM shipment_events
    UNION ALL SELECT 'inventory_movements', COUNT(*)::bigint FROM inventory_movements
    UNION ALL SELECT 'reviews', COUNT(*)::bigint FROM reviews
    UNION ALL SELECT 'webhook_events', COUNT(*)::bigint FROM webhook_events
    ORDER BY table_name
  `)
  const size = await db.query(`SELECT pg_size_pretty(SUM(pg_total_relation_size(format('%I.%I',schemaname,tablename)::regclass))) AS size FROM pg_tables WHERE schemaname=$1`, [config.databaseSchema])
  console.log(`Schema: ${config.databaseSchema}`)
  for (const row of result.rows) console.log(`${row.table_name.padEnd(22)} ${Number(row.rows).toLocaleString()}`)
  console.log(`${'total size'.padEnd(22)} ${size.rows[0].size || '0 bytes'}`)
}

main()
  .catch((error) => {
    console.error('Could not read database stats:', error.message)
    process.exitCode = 1
  })
  .finally(() => db.close())
