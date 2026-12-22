import pg from 'pg'

export function createPool(connectionString, ca) {
  const url = new URL(connectionString)
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('DATABASE_URL harus berupa URL PostgreSQL.')
  for (const option of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'ssl']) url.searchParams.delete(option)
  const pool = new pg.Pool({
    connectionString: url.href,
    ssl: { rejectUnauthorized: true, ...(ca && { ca }) },
    max: 2,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 6000,
    statement_timeout: 8000,
    application_name: 'ruang-drive',
    allowExitOnIdle: true
  })
  pool.on('error', error => console.error('Ruang Drive: database pool', error.code || error.name))
  return pool
}
