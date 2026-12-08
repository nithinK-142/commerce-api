import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import config from '../src/config.js'
import * as db from '../src/db.js'

const directory = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations')

export async function runMigrations() {
  await db.query(`CREATE SCHEMA IF NOT EXISTS "${config.databaseSchema}"`)
  await db.query(`CREATE TABLE IF NOT EXISTS ${db.table('schema_migrations')} (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`)

  const files = (await fs.readdir(directory)).filter((file) => file.endsWith('.sql')).sort()
  const client = await db.pool.connect()

  try {
    for (const file of files) {
      const exists = await db.query(`SELECT 1 FROM ${db.table('schema_migrations')} WHERE name = $1`, [file])
      if (exists.rowCount) continue

      const sql = await fs.readFile(path.join(directory, file), 'utf8')
      await client.query('BEGIN')
      try {
        await db.scopedClient(client).query(sql)
        await db.scopedClient(client).query(`INSERT INTO ${db.table('schema_migrations')} (name) VALUES ($1)`, [file])
        await client.query('COMMIT')
        console.log(`Applied ${file}`)
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      }
    }
    return files.length
  } finally {
    client.release()
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  runMigrations()
    .then((count) => console.log(`Migrations complete (${count} checked). Schema: ${config.databaseSchema}`))
    .catch((error) => {
      console.error('Migration failed:', error.message)
      process.exitCode = 1
    })
    .finally(() => db.close())
}
