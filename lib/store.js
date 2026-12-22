import { timingSafeEqual } from 'node:crypto'
import { AppError } from './drive.js'

export function createStore(pool) {

  async function transaction(work) {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const result = await work(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      throw error
    } finally {
      client.release()
    }
  }

  async function consume(client, bucket, cap, seconds) {
    const result = await client.query(`
      INSERT INTO ruang_drive.rate_limits AS limits (bucket, count, expires_at)
      VALUES ($1, 1, now() + make_interval(secs => $3))
      ON CONFLICT (bucket) DO UPDATE
        SET count = CASE WHEN limits.expires_at <= now() THEN 1 ELSE limits.count + 1 END,
            expires_at = CASE WHEN limits.expires_at <= now() THEN EXCLUDED.expires_at ELSE limits.expires_at END
      WHERE limits.expires_at <= now() OR limits.count < $2
      RETURNING count
    `, [bucket, cap, seconds])
    return result.rows[0]?.count || 0
  }

  async function removeExpired() {
    await pool.query(`
      DELETE FROM ruang_drive.challenges WHERE expires_at <= now();
      DELETE FROM ruang_drive.rate_limits WHERE expires_at <= now();
      DELETE FROM ruang_drive.oauth_states WHERE expires_at <= now();
      DELETE FROM ruang_drive.uploads WHERE expires_at <= now();
      DELETE FROM ruang_drive.sessions WHERE expires_at <= now();
    `)
  }

  return {
    close() { return pool.end() },
    async issueOtp({ challenge, identity, ip, otpProof, email, globalLimit }) {
      const rejected = new AppError(429, 'Batas pengiriman kode tercapai. Tunggu sebelum mencoba lagi.')
      const count = await transaction(async client => {
        if (!await consume(client, 'cooldown:' + identity, 1, 60)) throw rejected
        if (!await consume(client, 'mail-ip:' + ip, 8, 3600)) throw rejected
        if (!await consume(client, 'mail-user:' + identity, 6, 3600)) throw rejected
        const accepted = await consume(client, 'mail-budget', globalLimit, 86400)
        if (!accepted) throw rejected
        await client.query(`
          INSERT INTO ruang_drive.challenges (identity, nonce, email, proof, expires_at)
          VALUES ($1, $2, $3, $4, now() + interval '10 minutes')
          ON CONFLICT (identity) DO UPDATE
          SET nonce = EXCLUDED.nonce, email = EXCLUDED.email, proof = EXCLUDED.proof,
              attempts = 0, expires_at = EXCLUDED.expires_at
        `, [identity, challenge, email, otpProof])
        return accepted
      })
      if (count === 1) await removeExpired().catch(() => {})
      return count
    },
    discardOtp(identity, challenge) {
      return pool.query('DELETE FROM ruang_drive.challenges WHERE identity = $1 AND nonce = $2', [identity, challenge])
    },
    verifyOtp({ identity, challenge, otpProof, session, ip }) {
      return transaction(async client => {
        if (!await consume(client, 'verify-ip:' + ip, 30, 3600)) return 'limited'
        const { rows: [otp] } = await client.query(`
          SELECT email, proof, attempts FROM ruang_drive.challenges
          WHERE identity = $1 AND nonce = $2 AND expires_at > now() FOR UPDATE
        `, [identity, challenge])
        if (!otp) return 'invalid'
        if (!timingSafeEqual(Buffer.from(otp.proof), Buffer.from(otpProof))) {
          if (otp.attempts >= 4) await client.query('DELETE FROM ruang_drive.challenges WHERE identity = $1', [identity])
          else await client.query('UPDATE ruang_drive.challenges SET attempts = attempts + 1 WHERE identity = $1', [identity])
          return 'invalid'
        }
        await client.query('INSERT INTO ruang_drive.users (id, email) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING', [identity, otp.email])
        await client.query(`
          INSERT INTO ruang_drive.sessions (id, owner, expires_at) VALUES ($1, $2, now() + interval '7 days')
        `, [session, identity])
        await client.query('DELETE FROM ruang_drive.challenges WHERE identity = $1', [identity])
        return 'verified'
      })
    },
    async getSession(id) {
      const { rows } = await pool.query(`
        SELECT sessions.owner, users.email FROM ruang_drive.sessions
        JOIN ruang_drive.users ON users.id = sessions.owner
        WHERE sessions.id = $1 AND sessions.expires_at > now()
      `, [id])
      return rows[0] || null
    },
    deleteSession(id) { return pool.query('DELETE FROM ruang_drive.sessions WHERE id = $1', [id]) },
    async listAccounts(owner) {
      const { rows } = await pool.query(`
        SELECT details FROM ruang_drive.google_accounts WHERE owner = $1 ORDER BY details->>'email'
      `, [owner])
      return rows.map(row => row.details)
    },
    async getAccount(owner, id) {
      const { rows } = await pool.query('SELECT details FROM ruang_drive.google_accounts WHERE owner = $1 AND id = $2', [owner, id])
      return rows[0]?.details || null
    },
    putAccount(owner, account) {
      return pool.query(`
        INSERT INTO ruang_drive.google_accounts (owner, id, details) VALUES ($1, $2, $3)
        ON CONFLICT (owner, id) DO UPDATE SET details = EXCLUDED.details
      `, [owner, account.id, account])
    },
    deleteAccount(owner, id) { return pool.query('DELETE FROM ruang_drive.google_accounts WHERE owner = $1 AND id = $2', [owner, id]) },
    putOauth(id, value) {
      return pool.query(`
        INSERT INTO ruang_drive.oauth_states (id, session_id, details, expires_at)
        VALUES ($1, $2, $3, now() + interval '10 minutes')
      `, [id, value.session, value])
    },
    async takeOauth(id, session) {
      const { rows } = await pool.query(`
        DELETE FROM ruang_drive.oauth_states WHERE id = $1 AND session_id = $2 AND expires_at > now() RETURNING details
      `, [id, session])
      return rows[0]?.details || null
    },
    putUpload(owner, id, value) {
      return pool.query(`
        INSERT INTO ruang_drive.uploads (owner, account_id, id, details, expires_at)
        VALUES ($1, $2, $3, $4, now() + interval '1 hour')
        ON CONFLICT (owner, id) DO UPDATE SET details = EXCLUDED.details, expires_at = EXCLUDED.expires_at
      `, [owner, value.accountId, id, value])
    },
    async getUpload(owner, id) {
      const { rows } = await pool.query(`
        SELECT details FROM ruang_drive.uploads WHERE owner = $1 AND id = $2 AND expires_at > now()
      `, [owner, id])
      return rows[0]?.details || null
    }
  }
}
