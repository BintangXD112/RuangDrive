import { readFile } from 'node:fs/promises'
import { createPool } from '../lib/postgres.js'

const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL
if (!url) throw new Error('Isi MIGRATION_DATABASE_URL dengan kredensial operator PostgreSQL.')
const ca = process.env.DATABASE_CA_PEM ||
  (process.env.PGSSLROOTCERT ? await readFile(process.env.PGSSLROOTCERT, 'utf8') : undefined)
const sql = await readFile(new URL('../db/001_initial.sql', import.meta.url), 'utf8')
const pool = createPool(url, ca)
const client = await pool.connect()
try {
  await client.query('BEGIN')
  await client.query(sql)
  await client.query('COMMIT')
  console.log('Skema ruang_drive siap.')
} catch (error) {
  await client.query('ROLLBACK')
  throw error
} finally {
  client.release()
  await pool.end()
}
