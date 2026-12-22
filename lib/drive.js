import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { Readable } from 'node:stream'

const api = 'https://www.googleapis.com/drive/v3'
const tokenEndpoint = 'https://oauth2.googleapis.com/token'
export const folderMime = 'application/vnd.google-apps.folder'
export const driveScope = 'https://www.googleapis.com/auth/drive'
export const fileFields = 'id,name,mimeType,size,modifiedTime,starred,trashed,parents,driveId,webViewLink,capabilities(canDownload,canRename,canTrash,canUntrash,canMoveItemWithinDrive,canShare)'

export class AppError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const driveErrors = {
  401: 'Sesi Google berakhir. Hubungkan kembali akun ini.',
  403: 'Google Drive menolak tindakan ini. Periksa izin, kuota, atau kebijakan akun.',
  404: 'File atau folder tidak ditemukan di akun ini.',
  429: 'Batas permintaan Google tercapai. Coba lagi sebentar.'
}

async function checked(response) {
  if (!response.ok) {
    const status = driveErrors[response.status] ? response.status : response.status >= 500 ? 502 : 400
    throw new AppError(status, driveErrors[status] || 'Google Drive tidak dapat menyelesaikan tindakan ini.')
  }
  return response
}

const request = (url, options = {}) => fetch(url, {
  ...options, redirect: 'error', signal: AbortSignal.timeout(120_000)
})

export function quoted(value) {
  return "'" + value.replaceAll('\\', '\\\\').replaceAll("'", "\\'") + "'"
}

export function createGoogle({ clientId, clientSecret, callbackUrl, key }) {
  const tokens = new Map()
  const refreshes = new Map()
  const clientParams = { client_id: clientId, client_secret: clientSecret }

  function seal(value) {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64')
  }

  function open(value) {
    const data = Buffer.from(value, 'base64')
    const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
    decipher.setAuthTag(data.subarray(12, 28))
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')
  }

  async function exchange(parameters) {
    const result = await request(tokenEndpoint, {
      method: 'POST', body: new URLSearchParams({ ...clientParams, ...parameters })
    })
    if (!result.ok) throw new AppError(401, driveErrors[401])
    return result.json()
  }

  async function access(account) {
    const id = account.refresh
    const cached = tokens.get(id)
    if (cached?.until > Date.now()) return cached.value
    if (!refreshes.has(id)) {
      refreshes.set(id, exchange({ grant_type: 'refresh_token', refresh_token: open(id) }).then(result => {
        tokens.set(id, { value: result.access_token, until: Date.now() + (result.expires_in - 60) * 1000 })
        return result.access_token
      }).finally(() => refreshes.delete(id)))
    }
    return refreshes.get(id)
  }

  async function callWithToken(token, url, { method = 'GET', data, headers = {} } = {}) {
    return checked(await request(url, {
      method,
      headers: { Authorization: 'Bearer ' + token, ...(data && { 'Content-Type': 'application/json' }), ...headers },
      body: data ? JSON.stringify(data) : undefined
    }))
  }

  const aboutUrl = api + '/about?fields=user(displayName,emailAddress,permissionId),storageQuota(limit,usage)'
  async function call(account, path, parameters = {}, options) {
    let token = await access(account)
    const url = api + path + '?' + new URLSearchParams(parameters)
    try {
      return await callWithToken(token, url, options)
    } catch (error) {
      if (error.status !== 401) throw error
      if (tokens.get(account.refresh)?.value === token) tokens.delete(account.refresh)
      token = await access(account)
      return callWithToken(token, url, options)
    }
  }

  const filePath = id => '/files/' + encodeURIComponent(id)
  const listParams = { supportsAllDrives: 'true', includeItemsFromAllDrives: 'true', spaces: 'drive' }
  const fileParams = { supportsAllDrives: 'true', fields: fileFields }

  return {
    authorize(state, challenge, hint) {
      return 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
        client_id: clientId, redirect_uri: callbackUrl, scope: driveScope, response_type: 'code',
        access_type: 'offline', prompt: 'consent select_account', state, code_challenge: challenge,
        code_challenge_method: 'S256', ...(hint && { login_hint: hint })
      })
    },
    async connect(code, verifier) {
      const grant = await exchange({
        code, grant_type: 'authorization_code', redirect_uri: callbackUrl, code_verifier: verifier
      })
      if (!grant.scope?.split(' ').includes(driveScope) || !grant.refresh_token) {
        throw new AppError(403, 'Izinkan akses Google Drive saat menghubungkan akun.')
      }
      const result = await (await callWithToken(grant.access_token, aboutUrl)).json()
      const { permissionId: id, emailAddress: email, displayName: name } = result.user
      const refresh = seal(grant.refresh_token)
      tokens.set(refresh, { value: grant.access_token, until: Date.now() + (grant.expires_in - 60) * 1000 })
      return { id, email, name, refresh, storage: result.storageQuota }
    },
    forget(account) {
      tokens.delete(account.refresh)
    },
    async about(account) {
      return (await (await call(account, '/about', { fields: 'storageQuota(limit,usage)' })).json()).storageQuota
    },
    async drives(account, pageToken) {
      return (await call(account, '/drives', {
        pageSize: 100, fields: 'nextPageToken,drives(id,name)', ...(pageToken && { pageToken })
      })).json()
    },
    async list(account, { parent, view, search, type, cursor, driveId }) {
      const query = [view === 'trash' ? 'trashed = true' : 'trashed = false']
      if (parent) query.push(quoted(parent) + ' in parents')
      if (view === 'starred') query.push('starred = true')
      if (view === 'shared') query.push('sharedWithMe = true')
      if (view === 'folders') query.push('mimeType = ' + quoted(folderMime))
      if (type === 'files') query.push('mimeType != ' + quoted(folderMime))
      if (search) query.push('name contains ' + quoted(search))
      return (await call(account, '/files', {
        ...listParams, q: query.join(' and '), orderBy: 'modifiedTime desc,name_natural',
        fields: 'nextPageToken,files(' + fileFields + ')', pageSize: 50,
        ...(driveId && { corpora: 'drive', driveId }), ...(cursor && { pageToken: cursor })
      })).json()
    },
    async get(account, id) {
      return (await call(account, filePath(id), fileParams)).json()
    },
    async createFolder(account, { name, parent }) {
      return (await call(account, '/files', fileParams, {
        method: 'POST', data: { name, mimeType: folderMime, parents: [parent] }
      })).json()
    },
    async update(account, id, data) {
      const parameters = { ...fileParams }
      if (data.parent) {
        const [file, destination] = await Promise.all([
          this.get(account, id),
          data.parent === 'root' ? this.get(account, 'root') : { id: data.parent }
        ])
        if (file.parents?.includes(destination.id)) return file
        parameters.addParents = destination.id
        if (file.parents?.length) parameters.removeParents = file.parents.join(',')
        delete data.parent
      }
      return (await call(account, filePath(id), parameters, { method: 'PATCH', data })).json()
    },
    async share(account, id, emailAddress) {
      return (await call(account, filePath(id) + '/permissions', { supportsAllDrives: 'true' }, {
        method: 'POST', data: { type: 'user', role: 'reader', emailAddress }
      })).json()
    },
    async startUpload(account, { name, parent, mime, length }) {
      const token = await access(account)
      const url = 'https://www.googleapis.com/upload/drive/v3/files?' + new URLSearchParams({
        ...fileParams, uploadType: 'resumable'
      })
      const init = await callWithToken(token, url, {
        method: 'POST', data: { name, parents: [parent] },
        headers: { 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(length) }
      })
      const location = init.headers.get('location')
      if (!location || new URL(location).origin !== 'https://www.googleapis.com') {
        throw new AppError(502, 'Google tidak memberikan alamat unggahan yang valid.')
      }
      await init.body?.cancel()
      return location
    },
    async sendUpload(upload, bytes, offset) {
      const { location, mime, length } = upload
      const url = new URL(location)
      if (url.origin !== 'https://www.googleapis.com' || url.pathname !== '/upload/drive/v3/files') {
        throw new AppError(502, 'Alamat unggahan Google tidak valid.')
      }
      const range = bytes == null ? 'bytes */' + length :
        length > 0 ? 'bytes ' + offset + '-' + (offset + bytes.length - 1) + '/' + length : null
      const response = await fetch(url, {
        method: 'PUT', redirect: 'manual', signal: AbortSignal.timeout(60_000), body: bytes || Buffer.alloc(0),
        headers: { 'Content-Type': mime, ...(range && { 'Content-Range': range }) }
      })
      if (response.status === 308 && !response.headers.has('location')) {
        const end = response.headers.get('range')?.match(/^bytes=0-(\d+)$/i)
        await response.body?.cancel()
        return { offset: end ? Number(end[1]) + 1 : 0 }
      }
      return { complete: true, file: await (await checked(response)).json() }
    },
    async download(account, id) {
      const file = await this.get(account, id)
      const office = {
        'application/vnd.google-apps.document': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.docx'],
        'application/vnd.google-apps.spreadsheet': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx'],
        'application/vnd.google-apps.presentation': ['application/vnd.openxmlformats-officedocument.presentationml.presentation', '.pptx'],
        'application/vnd.google-apps.drawing': ['application/pdf', '.pdf']
      }[file.mimeType]
      if (!office && file.mimeType.startsWith('application/vnd.google-apps.')) {
        throw new AppError(400, 'Buka item ini di Google Drive untuk melihat opsi unduh.')
      }
      const response = office
        ? await call(account, filePath(id) + '/export', { mimeType: office[0] })
        : await call(account, filePath(id), { alt: 'media', supportsAllDrives: 'true' })
      return { name: file.name + (office?.[1] || ''), body: Readable.fromWeb(response.body) }
    }
  }
}
