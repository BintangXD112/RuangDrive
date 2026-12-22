import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto'
import { AppError } from './drive.js'

export const randomToken = () => randomBytes(32).toString('base64url')
export const tokenPattern = /^[A-Za-z0-9_-]{43}$/
export const digest = value => createHash('sha256').update(value).digest('base64url')

export function createAuth({ store, key, secure, resendKey, sender, allowlist = '', dailyBudget = 80, getIp }) {
  const cookieName = secure ? '__Host-ruang_session' : 'ruang_local_session'
  const cookieSettings = '; Path=/; HttpOnly; SameSite=Lax' + (secure ? '; Secure' : '')
  const allowed = new Set(allowlist.split(',').map(email => email.trim().toLowerCase()).filter(Boolean))
  const tag = (purpose, value) => createHmac('sha256', key).update(purpose + '\0' + value).digest('base64url')
  const ipTag = req => tag('address', getIp(req))
  const otpTag = (id, value) => tag('auth-code', id + ':' + value)
  const normalize = value => typeof value === 'string' ? value.trim().toLowerCase() : ''

  function setCookie(res, value, maxAge) {
    res.setHeader('Set-Cookie', cookieName + '=' + value + cookieSettings + '; Max-Age=' + maxAge)
  }

  async function session(req) {
    const cookie = req.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(cookieName + '='))?.slice(cookieName.length + 1)
    if (!tokenPattern.test(cookie || '')) return null
    const id = digest(cookie)
    const account = await store.getSession(id)
    return account ? { ...account, id } : null
  }

  return {
    session,
    async start(req, email) {
      const normalized = normalize(email)
      if (normalized.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/u.test(normalized)) {
        throw new AppError(400, 'Masukkan alamat email yang valid.')
      }
      const challenge = randomToken()
      if (allowed.size && !allowed.has(normalized)) return { challenge }
      const code = String(randomInt(0, 100_000_000)).padStart(8, '0')
      const identity = tag('identity', normalized)
      const reserved = await store.issueOtp({
        challenge, identity, ip: ipTag(req), otpProof: otpTag(challenge, code),
        email: normalized, globalLimit: dailyBudget
      })
      if (!reserved) throw new AppError(429, 'Batas pengiriman kode tercapai. Tunggu sebelum mencoba lagi.')
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
          headers: { Authorization: 'Bearer ' + resendKey, 'Content-Type': 'application/json',
            'Idempotency-Key': 'ruang/otp/' + challenge },
          body: JSON.stringify({
            from: sender, to: [normalized], subject: 'Kode verifikasi Ruang Drive',
            text: 'Kode verifikasi Ruang Drive Anda: ' + code + '\n\nKode ini berlaku 10 menit dan hanya bisa digunakan sekali. Jangan bagikan kode ini. Abaikan pesan ini jika Anda tidak meminta kode.'
          })
        })
        await response.body?.cancel()
        if (!response.ok) throw new Error('Resend rejected the request.')
      } catch {
        await store.discardOtp(identity, challenge).catch(() => {})
        throw new AppError(503, 'Kode belum dapat dikirim. Coba lagi sebentar.')
      }
      return { challenge }
    },
    async verify(req, res, data) {
      if (typeof data.challenge !== 'string' || !tokenPattern.test(data.challenge) ||
        typeof data.code !== 'string' || !/^\d{8}$/u.test(data.code)) throw new AppError(400, 'Masukkan kode 8 digit dari email.')
      const token = randomToken()
      const result = await store.verifyOtp({
        identity: tag('identity', normalize(data.email)), challenge: data.challenge,
        otpProof: otpTag(data.challenge, data.code), session: digest(token), ip: ipTag(req)
      })
      if (result === 'limited') throw new AppError(429, 'Terlalu banyak percobaan. Coba lagi nanti.')
      if (result !== 'verified') throw new AppError(401, 'Kode salah, kedaluwarsa, atau sudah digunakan.')
      setCookie(res, token, 604800)
    },
    async logout(req, res) {
      const current = await session(req)
      if (current) await store.deleteSession(current.id)
      setCookie(res, '', 0)
    }
  }
}
