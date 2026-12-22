import { createReadStream } from 'node:fs'
import { isIP } from 'node:net'
import { pipeline } from 'node:stream/promises'
import { AppError, createGoogle } from './drive.js'
import { createAuth, digest, randomToken, tokenPattern } from './auth.js'
import { createStore } from './store.js'
import { createPool } from './postgres.js'

const hosted = process.env.VERCEL === '1'
export const origin = new URL(process.env.APP_ORIGIN ||
  (hosted ? 'https://cloud.bintangxd.my.id' : 'http://localhost:3000'))
if (origin.href !== origin.origin + '/' || (origin.protocol !== 'https:' &&
    (hosted || origin.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(origin.hostname)))) {
  throw new Error('APP_ORIGIN harus berupa origin HTTPS, atau HTTP loopback untuk pengembangan lokal.')
}

const key = Buffer.from(process.env.APP_KEY || '', 'base64')
const authKey = Buffer.from(process.env.AUTH_KEY || '', 'base64')
const authSecret = authKey.length === 32 && !authKey.equals(key) ? authKey : null
const databaseUrl = process.env.DATABASE_URL
const databaseCa = process.env.DATABASE_CA_PEM
const needsProjectCa = databaseUrl && new URL(databaseUrl).hostname.endsWith('.aivencloud.com')
const store = databaseUrl && (!needsProjectCa || databaseCa) ? createStore(createPool(databaseUrl, databaseCa)) : null
const clientId = process.env.GOOGLE_CLIENT_ID
const clientSecret = process.env.GOOGLE_CLIENT_SECRET
const google = clientId && clientSecret && key.length === 32 ? createGoogle({
  clientId, clientSecret, key, callbackUrl: origin.origin + '/oauth/callback'
}) : null
const resendKey = process.env.RESEND_API_KEY
const sender = process.env.RESEND_FROM
const auth = authSecret && store && resendKey && sender ? createAuth({
  store, key: authSecret, secure: origin.protocol === 'https:', resendKey, sender,
  allowlist: process.env.ALLOWED_EMAILS,
  getIp(req) {
    const address = hosted ? req.headers['x-forwarded-for']?.split(',')[0]?.trim() : req.socket.remoteAddress
    return isIP(address || '') ? address : 'unknown'
  }
}) : null

const staticFiles = new Map([
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/login.js', ['login.js', 'text/javascript; charset=utf-8']],
  ['/icons.js', ['icons.js', 'text/javascript; charset=utf-8']],
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']],
  ['/drive-hero.png', ['drive-hero.png', 'image/png']]
])
const publicPages = new Map([
  ['/tentang', 'about.html'],
  ['/privasi', 'privacy.html'],
  ['/ketentuan', 'terms.html']
])
const chunkSize = 3 * 1024 * 1024

function setHeaders(res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self'; style-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
  if (origin.protocol === 'https:') res.setHeader('Strict-Transport-Security', 'max-age=31536000')
}

function json(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}

function redirect(res, url) {
  res.writeHead(303, { Location: url })
  res.end()
}

function serve(req, res, url, contentType) {
  res.setHeader('Content-Type', contentType)
  if (req.method === 'HEAD') return res.end()
  return pipeline(createReadStream(url), res)
}

const view = (req, res, file) => serve(req, res, new URL('../views/' + file, import.meta.url), 'text/html; charset=utf-8')

async function readBytes(req, limit) {
  const chunks = []
  let length = 0
  if (Number(req.headers['content-length']) > limit) throw new AppError(413, 'Permintaan terlalu besar.')
  for await (const chunk of req) {
    length += chunk.length
    if (length > limit) throw new AppError(413, 'Permintaan terlalu besar.')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, length)
}

async function readJson(req) {
  const body = await readBytes(req, 16384)
  try {
    const data = JSON.parse(body.toString('utf8'))
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error()
    return data
  } catch {
    throw new AppError(400, 'Data permintaan tidak valid.')
  }
}

function field(value, max = 256) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f]/u.test(value)) {
    throw new AppError(400, 'Nama atau nilai yang dimasukkan tidak valid.')
  }
  return value.trim()
}

function validateMutation(req) {
  if (req.headers.origin !== origin.origin || req.headers['x-ruang-request'] !== '1') {
    throw new AppError(403, 'Permintaan harus berasal dari Ruang Drive.')
  }
}

async function authRoute(req, res, pathname) {
  if (req.method !== 'POST') throw new AppError(404, 'Halaman tidak ditemukan.')
  validateMutation(req)
  if (!auth) throw new AppError(503, 'Layanan verifikasi email belum dikonfigurasi.')
  if (pathname === '/api/auth/start') return json(res, await auth.start(req, (await readJson(req)).email))
  if (pathname === '/api/auth/verify') {
    await auth.verify(req, res, await readJson(req))
    return json(res, { ok: true })
  }
  if (pathname === '/api/auth/logout') {
    await auth.logout(req, res)
    return json(res, { ok: true })
  }
  throw new AppError(404, 'Halaman tidak ditemukan.')
}

async function oauthRoute(req, res, pathname, query, current) {
  if (!google) throw new AppError(503, 'Google OAuth belum dikonfigurasi.')
  if (pathname === '/oauth/start' && req.method === 'POST') {
    const { accountId } = await readJson(req)
    const account = accountId ? await store.getAccount(current.owner, field(accountId)) : null
    if (accountId && !account) throw new AppError(404, 'Akun Drive tidak ditemukan.')
    const state = randomToken()
    const verifier = randomToken()
    await store.putOauth(digest(state), { session: current.id, verifier, accountId: account?.id })
    return json(res, { url: google.authorize(state, digest(verifier), account?.email) })
  }
  if (pathname === '/oauth/callback' && req.method === 'GET') {
    try {
      const state = query.get('state')
      const attempt = tokenPattern.test(state || '') ? await store.takeOauth(digest(state), current.id) : null
      if (!attempt) return redirect(res, '/?connection=error')
      const code = query.get('code')
      if (!code) return redirect(res, '/?connection=cancelled')
      const account = await google.connect(code, attempt.verifier)
      if (attempt.accountId && attempt.accountId !== account.id) {
        google.forget(account)
        return redirect(res, '/?connection=mismatch')
      }
      if (!await store.getSession(current.id)) {
        google.forget(account)
        return redirect(res, '/masuk')
      }
      const previous = await store.getAccount(current.owner, account.id)
      await store.putAccount(current.owner, account)
      if (previous) google.forget(previous)
      return redirect(res, '/?connection=ok')
    } catch (error) {
      return redirect(res, error.status === 403 ? '/?connection=permission' : '/?connection=error')
    }
  }
  throw new AppError(404, 'Halaman tidak ditemukan.')
}

async function uploadRoute(req, res, account, owner, uploadId, query) {
  if (req.method === 'POST' && !uploadId) {
    const data = await readJson(req)
    const { length } = data
    if (!Number.isSafeInteger(length) || length < 0) throw new AppError(400, 'Ukuran file tidak valid.')
    const mime = typeof data.mime === 'string' && /^(?:[\w.+-]+\/[\w.+-]+)$/u.test(data.mime) ? data.mime : 'application/octet-stream'
    const location = await google.startUpload(account, {
      name: field(data.name, 1024), parent: field(data.parent || 'root'), mime, length
    })
    const id = randomToken()
    await store.putUpload(owner, id, { location, mime, length, accountId: account.id, grant: digest(account.refresh) })
    return json(res, { id, chunkSize }, 201)
  }
  if (!tokenPattern.test(uploadId || '') || !['GET', 'PUT'].includes(req.method)) throw new AppError(404, 'Unggahan tidak ditemukan.')
  const upload = await store.getUpload(owner, uploadId)
  if (!upload || upload.accountId !== account.id || upload.grant !== digest(account.refresh)) {
    throw new AppError(404, 'Unggahan sudah kedaluwarsa atau tidak ditemukan.')
  }
  if (upload.result) return json(res, upload.result)
  if (req.method === 'GET') return json(res, await google.sendUpload(upload, null))
  const offset = Number(query.get('offset'))
  const bytes = await readBytes(req, chunkSize)
  if (!query.has('offset') || !Number.isSafeInteger(offset) || offset < 0 || offset + bytes.length > upload.length ||
      (upload.length > 0 && !bytes.length) || (offset + bytes.length < upload.length && bytes.length % (256 * 1024) !== 0)) {
    throw new AppError(400, 'Posisi atau ukuran potongan unggahan tidak valid.')
  }
  const result = await google.sendUpload(upload, bytes, offset)
  if (result.complete) await store.putUpload(owner, uploadId, { ...upload, result })
  return json(res, result)
}

async function driveRoute(req, res, pathname, query, current) {
  const match = pathname.match(/^\/api\/accounts\/([\w-]+)(?:\/(files|folders|upload|storage|drives)(?:\/([\w-]+)(?:\/(download|share))?)?)?$/)
  if (!match) throw new AppError(404, 'Halaman tidak ditemukan.')
  if (!google) throw new AppError(503, 'Google OAuth belum dikonfigurasi.')
  const [, accountId, resource, fileId, action] = match
  const account = await store.getAccount(current.owner, accountId)
  if (!account) throw new AppError(404, 'Akun Drive tidak ditemukan.')
  const { method } = req

  if (!resource && method === 'DELETE') {
    await store.deleteAccount(current.owner, account.id)
    google.forget(account)
    return json(res, { ok: true })
  }
  if (resource === 'storage' && method === 'GET') return json(res, await google.about(account))
  if (resource === 'drives' && method === 'GET') return json(res, await google.drives(account, query.get('cursor')))
  if (resource === 'files' && !fileId && method === 'GET') {
    return json(res, await google.list(account, {
      parent: query.get('parent'), view: query.get('view'), search: query.get('q')?.slice(0, 256),
      cursor: query.get('cursor'), type: query.get('type'), driveId: query.get('drive')
    }))
  }
  if (resource === 'folders' && method === 'POST') {
    const data = await readJson(req)
    return json(res, await google.createFolder(account, { name: field(data.name), parent: field(data.parent || 'root') }), 201)
  }
  if (resource === 'upload' && !action) return uploadRoute(req, res, account, current.owner, fileId, query)
  if (resource === 'files' && fileId && !action && method === 'PATCH') {
    const data = await readJson(req)
    const changes = {}
    if (data.name !== undefined) changes.name = field(data.name, 1024)
    if (data.parent !== undefined) changes.parent = field(data.parent)
    if (typeof data.starred === 'boolean') changes.starred = data.starred
    if (typeof data.trashed === 'boolean') changes.trashed = data.trashed
    if (!Object.keys(changes).length) throw new AppError(400, 'Pilih perubahan yang ingin disimpan.')
    return json(res, await google.update(account, fileId, changes))
  }
  if (resource === 'files' && fileId && action === 'share' && method === 'POST') {
    const email = field((await readJson(req)).email)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) throw new AppError(400, 'Masukkan alamat email yang valid.')
    return json(res, await google.share(account, fileId, email), 201)
  }
  if (resource === 'files' && fileId && action === 'download' && method === 'GET') {
    const { name, body } = await google.download(account, fileId)
    const encoded = encodeURIComponent(name.toWellFormed()).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16))
    res.setHeader('Content-Type', 'application/octet-stream')
    res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encoded)
    return pipeline(body, res)
  }
  throw new AppError(404, 'Tindakan tidak ditemukan.')
}

async function handle(req, res) {
  setHeaders(res)
  const url = new URL(req.url, origin)
  const query = url.searchParams
  const pathname = hosted && url.pathname === '/api/router' && query.has('__route') ? '/' + query.get('__route') : url.pathname
  const reading = req.method === 'GET' || req.method === 'HEAD'
  if (req.headers.host !== origin.host) {
    if (hosted && reading && (pathname === '/' || pathname === '/masuk')) return redirect(res, origin.origin + '/masuk')
    throw new AppError(403, 'Gunakan alamat ' + origin.origin + '.')
  }
  if (reading && staticFiles.has(pathname)) {
    const [file, contentType] = staticFiles.get(pathname)
    return serve(req, res, new URL('../public/' + file, import.meta.url), contentType)
  }
  if (reading && publicPages.has(pathname)) return view(req, res, publicPages.get(pathname))
  if (pathname.startsWith('/api/auth/')) return authRoute(req, res, pathname)
  const current = auth ? await auth.session(req) : null
  if (pathname === '/masuk' && reading) return current ? redirect(res, '/') : view(req, res, 'login.html')
  if (pathname === '/' && reading) return current ? view(req, res, 'dashboard.html') : redirect(res, '/masuk')
  if (!current) {
    res.setHeader('X-Ruang-Login', '1')
    throw new AppError(401, 'Verifikasi email untuk membuka Ruang Drive.')
  }
  if (!reading) validateMutation(req)
  if (pathname.startsWith('/oauth/')) return oauthRoute(req, res, pathname, query, current)
  if (pathname === '/api/session' && req.method === 'GET') {
    const accounts = await store.listAccounts(current.owner)
    return json(res, {
      email: current.email, driveReady: Boolean(google),
      accounts: accounts.map(({ id, name, email, storage }) => ({ id, name, email, storage }))
    })
  }
  return driveRoute(req, res, pathname, query, current)
}

export async function handleRequest(req, res) {
  try {
    await handle(req, res)
  } catch (error) {
    if (res.headersSent || res.destroyed) return res.destroy()
    if (error instanceof AppError) return json(res, { error: error.message }, error.status)
    console.error('Ruang Drive: request failed', error.name, error.code || error.cause?.code || '')
    return json(res, { error: 'Terjadi gangguan saat memproses permintaan. Coba lagi.' }, 502)
  }
}
